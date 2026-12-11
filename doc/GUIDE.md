# Guide d'utilisation de yang-browser-engine

`yang-browser-engine` est un moteur YANG 1.1 écrit en TypeScript et conçu pour
tourner **dans le navigateur, sans serveur** : il analyse des sources YANG
(grammaire RFC 7950), construit l'ensemble de modules transitif, compile les
modèles de données en schéma, puis valide des arbres d'instance XML contre ce
schéma. Il embarque aussi des outils Nomina (aide à la saisie, candidats), un
adaptateur JSON RFC 7951, des constructeurs de requêtes RESTCONF (RFC 8040) et
une CLI de précompilation pour la production.

Ce guide explique **comment utiliser le projet** de bout en bout. La couverture
normative détaillée (ce qui est conforme, partiel ou exclu) vit dans
[CONFORMANCE.md](CONFORMANCE.md) ; les exemples exécutables hors bibliothèque
sont dans [examples/](../examples/). Ce guide ET la liste des API publiques sont
contrôlés par un test de régression : `npx vitest run
tests/documentation.test.ts` échoue si le guide cite une API qui n'existe pas
dans le baril public.

## 1. Installation et imports

```sh
npm install yang-browser-engine
```

Le paquet expose **deux points d'entrée** : la racine (`.`) pour le moteur, et
`yang-browser-engine/react` (§6) pour les bindings React (peer dependency
optionnelle). Les fichiers `.d.ts` sont
embarqués, la bibliothèque reste utilisable en TypeScript sans configuration :

```ts
import {
  parseYang,
  resolveModuleSet,
  compileYangModules,
  validateDataTree,
} from "yang-browser-engine";
```

## 2. Le pipeline complet

Toute utilisation suit la même chaîne : **parse → résolution → compilation →
validation**. Lazy errors ne sont pas tolérées : chaque étape rapporte ses
propres diagnostics et refuse d'inventer des données pour continuer.

| Étape | API | Entrée | Sortie |
| --- | --- | --- | --- |
| Analyse syntaxique | `parseYang` | texte YANG | `YangModule` (AST) |
| Fermeture des modules | `resolveModuleSet` | racines + chargeur | `YangModuleSet` |
| Compilation | `compileYangModules` | module set | `CompiledYangSchema` |
| Validation d'instance | `validateDataTree` | schéma + document XML | statut + problèmes |
| Candidats de saisie | `evaluateCandidates` | schéma + document + chemin | évaluations |
| Aides de formulaire | `createFormModel` | schéma compilé (ou `YangModule`) | champs typés, choices, opérations |

```ts
import { parseYang } from "yang-browser-engine";

const source = `
  module acme-router {
    yang-version 1.1;
    namespace "urn:example:acme-router";
    prefix ar;
    revision 2026-01-01;
    container interfaces {
      list interface {
        key "name";
        leaf name { type string; }
        leaf speed { type uint32; }
      }
    }
  }
`;

let root;
try {
  root = parseYang(source);
} catch (error) {
  if (error instanceof YangSyntaxError) {
    console.error(`YANG invalide ligne ${error.line}: ${error.message}`);
  }
  throw error;
}
```

`parseYang` construit un **AST générique localisé à la source** : chaque
statement de l'arbre porte ses positions, ce qui permet aux diagnostics des
étapes suivantes de citer la ligne fautive. `YangSyntaxError` porte `line`,
`column` et `message`.

### 2.1 Télécharger et résoudre les imports

Le moteur ne sait PAS lire des fichiers : vous fournissez un **chargeur**
objet exposant `loadModule(name, revision?)` (et `loadSubmodule(name,
revision?)` si vos modules utilisent `include`) ; chaque charge peut rendre le
texte source, un module déjà parsé, ou `undefined` quand rien n'existe. Le moteur l'appelle pour chaque import transitif, avec
les garanties suivantes : la boucle d'import est détectée, les budgets
dépassés interrompent la résolution, et les racines doivent être fournies
comme modules déjà parsés (le chargeur sert uniquement les dépendances).

```ts
import { parseYang, resolveModuleSet } from "yang-browser-engine";

const root = parseYang(source);
const controller = new AbortController();

const loader = {
  async loadModule(name: string) {
    const response = await fetch(`/yang/${name}.yang`);
    if (!response.ok) return undefined;                        // module introuvable → diagnostic
    return response.text();
  },
};

const set = await resolveModuleSet([root], loader, {
  signal: controller.signal,
  budget: {
    maxModules: 200,
    maxSubmodules: 200,
    maxDepth: 20,
    maxSourceCharacters: 8_000_000,
    deadlineMs: 30_000,
  },
});

if (set.diagnostics.length > 0) {
  for (const diagnostic of set.diagnostics) {
    console.error(`résolution : ${diagnostic.code} – ${diagnostic.message}`);
  }
  throw new Error("fermeture de modules incomplète");
}
```

Le résultat `YangModuleSet` contient `roots`, `modules`, `submodules` et
`diagnostics` (codes `missing-module`, `import-cycle`, `include-cycle`,
`duplicate-revision`, `ambiguous-revision`, `unexpected-document`,
`invalid-belongs-to`, `budget-exceeded`, `cancelled`). Sans option `budget`, la résolution reste **illimitée**
: passez toujours un budget en environnement non maîtrisé (voir §9).

### 2.2 Compiler le schéma

`compileYangModules` transforme le module set en `CompiledYangSchema` :
modèles de données assemblés (augments appliqués, deviates intégrés),
identités, enums, bits et fonctions attachés à leurs déclarations. Les
diagnostics de compilation sont des problèmes **réparables** ou des fois où le
moteur garde un comportement défini : lisez-les, décidez, puis validez.

```ts
import { compileYangModules } from "yang-browser-engine";

const schema = compileYangModules(set, {
  enabledFeatures: new Set(["acme-router:dual-stack"]),
  budget: { maxSchemaNodes: 50_000 },
});

for (const diagnostic of schema.diagnostics) {
  console.error(`compilation : ${diagnostic.code} – ${diagnostic.message}`);
}
```

Par défaut **tous les `feature` sont disponibles** ; passez `enabledFeatures`
pour réduire à un profil précis. L'option `budget.maxSchemaNodes` plafonne la
taille du schéma produit — un module hostile ne doit jamais pouvoir gonfler
l'objet sans limite.

### 2.3 Valider une instance

La validation d'instance vérifie un arbre d'instance XML (clés, cardinalités,
`mandatory`, `unique`, leafrefs, instance-identifiers, `must`, `when`) et rend
un statut à trois états :

- `valid` — aucune violation constatée ;
- `invalid` — au moins une violation déterminée (problème `code` + `path`) ;
- `indeterminate` — des contraintes n'ont pas pu être évaluées (ex. XPath
  non supporté) ; le problème identifie les contraintes en cause.

```ts
import { validateDataTree } from "yang-browser-engine";

const instanceDoc = new DOMParser().parseFromString(instanceXml, "text/xml");

const result = validateDataTree(schema, instanceDoc, {
  includeState: false,
  deadlineMs: 5_000,
  signal: controller.signal,
});

if (result.status !== "valid") {
  for (const issue of result.issues) {
    console.error(`${issue.code} @ ${issue.path} : ${issue.message}`);
  }
}
```

Codes de problème produits (`ValidationIssue.code`, chacun documenté dans
`src/validation/validate-instance.ts` à côté de la règle RFC 7950 qu'il
implémente) :

| Code | Signification |
| --- | --- |
| `too-few-elements` | `min-elements` non atteint (liste/leaf-list) |
| `too-many-elements` | `max-elements` dépassé |
| `missing-key` | clé d'entrée de liste absente |
| `duplicate-key` | deux entrées partagent une même clé (`key`) |
| `missing-mandatory` | `mandatory true` non présent |
| `missing-choice` | aucun noeud présent pour un `choice` obligatoire |
| `unique-violation` | two fils avec une valeur « unique » identique |
| `leafref-dangling` | valeur `leafref` sans cible (`require-instance`) |
| `instance-identifier-invalid` | instance-identifier syntaxiquement faux |
| `instance-identifier-dangling` | instance-identifier sans noeud réel |
| `must-unmet` | expression `must` fausse |
| `when-unexpected-node` | noeud présent alors que son `when` est faux |
| `cancelled` | validation interrompue par le signal/délai |

## 3. Lire le schéma compilé

`schema.modules` expose un `CompiledModule` par module compilé, avec les
modèles de données assemblés. Le format de chaque noeud est celui des types `CompiledSchemaNode`/`CompiledModule` déclarés dans
`src/yang/compiler.ts`. Deux raccourcis utiles : les chemins de
schémas (`acme-rooter:interfaces/acme-router:interface`) servent d'identifiants
stables dans les API ci-dessous, et le moteur sérialise les entiers 64 bits et
les `decimal64` en chaînes — jamais en nombres JavaScript.

## 4. Candidats de saisie (`evaluateCandidates`)

Une interface de saisie a besoin des **valeurs acceptables** d'un noeud : les
valeurs d'enum, les bits, les unes des identités dérivées, les valeurs déjà
clés d'une liste référencée par un leafref... `evaluateCandidates` évalue
chaque candidat possibles les contraintes du schéma et rend un statut par
candidat.

```ts
import { evaluateCandidates } from "yang-browser-engine";

const result2 = evaluateCandidates(
  schema,
  instanceDoc,
  "/acme-router:interfaces/acme-router:interface/acme-router:speed",
  { bitsSelection: ["notify", "trap"], signal: controller.signal, deadlineMs: 5_000 },
);

for (const candidate of result2.candidates) {
  console.log(candidate.value, candidate.status, candidate.reasons.length ? candidate.reasons : "");
}
```

`result2.domain` indique le type de domaine évalué (`none` quand le noeud n'a
pas de domaine fini — les candidats sont alors vides). L'option
`bitsSelection` permet d'évaluer les bits **combinés** à une sélection
existante. Les XPath des contraintes qui échouent à l'évaluation marquent le
candidat `indeterminate` (jamais « valide » par silence).

## 5. Aides de formulaire (`createFormModel`)

`createFormModel` construit les métadonnées de formulaire depuis un **schéma
compilé** (`CompiledYangSchema`) : champs (`FormField`), types d'origine YANG,
contraintes à évaluer, opérations `rpc` **et** `action`, structure
`choice`/`case`. Les `uses`, `augment` et `deviation` sont déjà appliqués par
le compilateur — le formulaire décrit le schéma développé complet. C'est un
modèle neutre, sans aucun DOM : la couche UI (React, Lit, …) reste à votre charge.

```ts
import { canonicalFormOf, compileYangModules, createFormModel, parseYang, resolveModuleSet, validateFormValue } from "yang-browser-engine";

const moduleSet = await resolveModuleSet([parseYang(source)], { loadModule });
const schema = compileYangModules(moduleSet, { enabledFeatures: new Set(["acme-router:turbo"]) });
const model = createFormModel(schema, { module: "acme-router" });
const field = model.fields.find((candidate) => candidate.path === "/interfaces/interface/speed")!;

const verdict = validateFormValue(field, "9000");
if (verdict.status !== "valid") {
  for (const problem of verdict.errors) console.error(`${problem.code}: ${problem.message}`);
}

const normalized = canonicalFormOf(field, "9000");
```

La compilation sans `enabledFeatures` considère chaque `feature` déclarée
comme disponible ; avec un ensemble explicite, les nœuds et les valeurs
`enum`/`bit` dont les `if-feature` ne sont pas satisfaits disparaissent du
formulaire (options filtrées, nœuds omis). `createFormModel(YangModule)`
reste accepté : le module est alors compilé à la volée avec les `options.modules`
fournis (fermeture d'imports complète attendue).

La structure **choix/cas** (RFC 7950 §7.9) est exposée dans `model.choices` :
au plus un `case` par `choice` est actif, donc une feuille `mandatory` d'un
case n'est exigée que lorsque son case est actif — ses champs portent
`casePath`/`caseName` (leur `required` reste `false`), et chaque `case`
recense ses feuilles obligatoires dans `requiredFieldPaths` pour l'UI ou le
validateur haut niveau. Les champs hors `choice` gardent leur `required`
habituel.

Enfin, `model.topModules` associe à chaque nœud racine son module de
déclaration : `formValuesToRestconfBody` qualifie chaque ressource top-level
avec le module approprié (multi-modules), et `model.operations` porte les
actions (`kind: "action"`, champs préfixés du chemin d'ancrage) autant que
les rpcs.

`validateFormValue` retourne aussi `pending` : la liste des contraintes
(`must`, `when`, `if-feature`) que le moteur ne peut pas évaluer à ce niveau —
l'UI doit les considérer comme **peut-être invalides**, pas valides. Enfin,
`canonicalFormOf(field, value)` normalise une saisie (booléen, décimal, bits…)
avant envoi.

**Limites connues (honnêteté)** : les notifications ne sont pas modélisées
(leur payload arrive par flux, pas par formulaire) ; les champs sous `case`
restent `pending` sur leurs vérifications croisées `leafref` s'ils sont
trouvés par chemin nu.

L'**API de binding** (roadmap Stage 8.4) assiste l'UI pour la sélection du
case actif et le ciblage d'une entrée de liste, alignée sur le contrat de
`formValuesToRestconfBody` (les entrées vivent à la liste `[*]`, chaque
enregistrement clé par les chemins complets des champs enfants) :

```ts
import { activeCaseFields, activeRequiredValues, listEntryFields, listEntryValues, withListEntry } from "yang-browser-engine";

const visible = activeCaseFields(model, new Map([["/conn/transport", "tls"]]));
const requiredNow = activeRequiredValues(model, new Map([["/conn/transport", "tls"]]));
const routeFields = listEntryFields(model, "/conn/routes/route[*]");
const row = listEntryValues(values, "/conn/routes/route[*]", 1);
const edited = withListEntry(values, "/conn/routes/route[*]", 1, { ...row, "/conn/routes/route[*]/target": "10.0.0.9" });
```

`activeCaseFields` retourne les champs hors choix + ceux du case actif ; un
choix ou un case inconnu est une erreur de binding signalée. La carte de
sélection accepte `undefined` (aucun case actif). `withListEntry` ne modifie
jamais la carte d'entrée (snapshot immuable).

## 6. React (`yang-browser-engine/react`)

Le sous-chemin `yang-browser-engine/react` fournit des hooks **headless** (roadmap Stage 8.4) : état sérialisable, sûr sous React strict mode et rendu
concurrent. React est une **peer dependency optionnelle** — le noyau du
moteur n'en dépend pas et les projets non-React n'installent rien.

```ts
import { YangProvider, useYangSchema, useFormModel, useFieldValidation } from "yang-browser-engine/react";
```

`YangProvider` initialise le moteur **dans un effet** (roadmap Stage 8.4) : le premier
rendu — serveur ou prérendu — montre un état `loading` et l'hydratation ne
diverge pas. Deux entrées possibles : `schema` déjà compilé (rendu `ready` dès
le premier rendu) ou une fabrique `compile: () => Promise<CompiledYangSchema>`
(effet au montage, résultats périmés ignorés, erreurs exposées en texte).

```ts
const app = createElement(YangProvider, { schema: compiledSchema },
  createElement(AppBody));
```

Les hooks: `useYangSchema()` (état loading/ready/error), `useFormModel(options?)`
(modèle de formulaire mémorisé du §5, `undefined` pendant le chargement),
`useFieldValidation(field, value)` (verdict par champ), `useDataValidation(document)`
(validation d'arbre complète), `useCandidates(document, path)` (candidats
contextuels du §4), `useYangRestconfSchema(options)` (pipeline RESTCONF complet du §9 en un appel, §6.5), `useRestconfSubscription(options)` (souscription dynamique du §9, §6.6), `useValidatedGetBody(options)` (validation d'un corps GET hors thread, §6.7) et `useRestconfResource(client, path, { resource })` (GET
RFC 8040 avec donnees brutes JSON, état loading/ready/error, `refetch()`,
abandon à démontage) ; l'état `ready` expose aussi `etag` et `lastModified`
de la lecture — les validateurs conditionnels du §6.2 peuvent s'en servir
(`conditionalHeaders`, 10.1.6). Les options `restconfRoot` (racine RESTCONF,
défaut `/restconf`) et `query` (`depth`, `content`, `with-defaults`, `fields`)
pilotent la requête GET ; `select` transforme la réponse brute (ou `resource`	extrait le nœud nommé) sans refetcher — changer l'un ou l'autre ne relance
pas la requête, changer `send.timeoutMs` oui. Le flux d'édition optimiste se
documente en §6.2 ci-dessous.

## 6.1 Worker (roadmap Stage 8.4)

La validation et la compilation peuvent sortir du fil principal:
`createYangRunner({ worker, parseXml })` délègue à un module worker; sans
`worker`, le même gestionnaire tourne sur le fil appelant (réponses
identiques). Les schémas traversent la frontière en données pures (structured
clone) et le XML d'instance passe en texte, parsé par le parser de l'hôte.

```ts
import { createYangRunner, spawnYangWorker, YangTaskCancelledError } from "yang-browser-engine/react";

const runner = createYangRunner({ worker: spawnYangWorker(), parseXml: (text) => new DOMParser().parseFromString(text, "application/xml") });
const task = runner.compile([source1, source2], { enabledFeatures: ["acme-router:turbo"] });
const { schema, diagnostics } = await task; // plain data
task.cancel(); // → rejette avec YangTaskCancelledError
const verdict = await runner.validate(schema, instanceXml, { deadlineMs: 5000 });
```

`runner.validate/candidates/formModel` retournent des données sérialisables;
les tâches longues ne s'interrompent que là où le moteur vérifie les signaux
(visites de validation) — la limite XPath synchrone est documentée au Stage 7b P2 de la roadmap.

```ts
const model = useFormModel({ module: "acme-router" });
const field = model?.fields.at(0);
const verdict = useFieldValidation(field, "9000");
```

## 6.2 Édition optimiste (`useOptimisticEdit`, roadmap Stage 8.4)

Le flux d'édition enchaîne validation locale → décision → `PATCH`/`PUT` →
réconciliation serveur, chaque étape exposée en données pures :

```ts
import { useOptimisticEdit } from "yang-browser-engine/react";

const edit = useOptimisticEdit({
  model, client,
  resource: { module: "conf", name: "relay" },
  method: "PATCH",   // "PATCH" (défaut) | "PUT" | "POST" | "DELETE"
});

const outcome = await edit.submit(values, { etag });
// outcome.kind: "blocked" | "done" | "failed" | "cancelled"
// edit.status : "idle" → "sending" → "blocked" | "done" | "failed"
```

Pour remplir `If-Match` depuis la dernière lecture, passez `read: { path, etag }`
— le hook n'envoie l'en-tête que si le chemin lu **est** le chemin cible (un
lecteur d'ancêtre ou de descendant n'est pas valide pour cette ressource) ;
sinon l'en-tête est omis, jamais deviné, et un `etag` explicite par soumission
gagne toujours.

Le `path` accepte des segments complets (`keys`, `leafListValue` inclus) : une
entrée de liste s'adresse par `{ module, name, keys: [{ name, value }] }` et le
corps suit le contrat du §5 pour une liste racine. Quatre méthodes, chacune avec
son issue RFC 8040 : `PATCH` fusionne (204), `PUT` remplace (201 si création,
204 si remplacement), `POST` crée — l'hôte passe le chemin de l'**instance** et
le hook vise le **parent** avec le nouvel enfant dans le corps (une instance
racine vise `{+restconf}/data`) — et `DELETE` supprime (204). Toute autre 2xx
est refusée comme violation de protocole, pas comme succès. Une création répond
201 avec un en-tête `Location` : fournissez le schéma compilé (`schema`) pour que
le hook le relit en segments dans `outcome.location` ; sans schéma, l'en-tête est
vérifié mais non parsé.

Sémantique de fusion : une valeur **absente** de la carte signifie « non
touchée » — elle ne déclenche jamais d'erreur locale (seul le serveur sait ce
qui est déjà stocké) ; les entrées de liste sont validées entrée par entrée
avec le numéro attaché aux problèmes. Un verdict `invalid` bloque **avant** le fil avec
les raisons en clair ; un verdict `indeterminate` part sur le fil avec ses
raisons `pending.*` visibles — le serveur reste l'autorité — ou se bloque
explicitement via `onIndeterminate: "block"`. Le corps vient du contrat du §5
(`formValuesToRestconfBody`, y compris pour un leaf/leaf-list racine qui EST la
ressource), PATCH par défaut / PUT à la demande avec `If-Match` par soumission ;
les erreurs RFC 8040 §7 du serveur reviennent dans `outcome.server`
(`errorTag`, `errorPath`, `errorMessages`, `httpStatus`) — y compris le 412
typé d'une édition périmée — avec `outcome.server.fieldErrors` résolvant le
`error-path` du serveur vers le champ du modèle (et les entrées de liste
traversées) ; l'`ETag` de réponse dans `outcome.etag`, et un corps vide (aucune
modification sous la sémantique de fusion) bloque explicitement au lieu d'un
envoi silencieux. Quand le `error-path` ne se résout pas, `fieldErrors` est
omis — jamais deviné.

Pour `validateOptimisticValues(fields, values)` (vérification locale seule),
mêmes règles, sans envoi.

## 6.3 Invocation d'opérations (`useRestconfOperation`, roadmap Stage 8.4)

Un hook de mutation pour les RPCs et les actions (10.1.1) : une `invoke` par
appel, un état loading/error/output et l'annulation. Les RPCs visent le
sous-arbre `/operations` ; les actions visent leur ressource de données avec
les clés de liste.

```ts
import { useRestconfOperation } from "yang-browser-engine/react";

const op = useRestconfOperation(client, operation, { path, timeoutMs: 5000 });
// operation vient de createFormModel(...).operations — kind "rpc" ou "action"
const outcome = await op.invoke({ seconds: 5 });
// outcome.kind : "done" | "cancelled" | "failed"
// op.status : "idle" → "sending" → "done" | "error" (annulation → "idle")
op.cancel(); // annule l'appel en vol
```

Les problèmes structurels (chemin parent erroné, input sur une opération sans
input) **rejettent** — erreurs de programmeur, comme dans `useOptimisticEdit` ;
l'état n'est pas touché. Les échecs d'envoi ressortent en données pures
(`message`, `httpStatus`, `errorTag`, `errorMessages`) ; une annulation ressort
en `cancelled` et ramène le hook à `idle`. Un signal hôte passé dans les options
annule l'appel en vol ; `op.output` porte la sortie lue (`readRestconfRpcOutput`)
du dernier appel abouti, vide pendant l'envoi.

## 6.4 Notifications (`useRestconfNotifications`, roadmap Stage 8.4)

Un hook pour le flux de notifications §204 : un cycle de vie sûr sous les
double effets de StrictMode, les quatre états du flux et un tampon borné des
derniers N notifications.

```ts
import { useRestconfNotifications } from "yang-browser-engine/react";

const notifications = useRestconfNotifications({
  baseUrl: "https://host",
  bufferSize: 20, // défaut 50 — concerné d'affichage, ne rouvre jamais le flux
});
// notifications.state : "connecting" | "open" | "reconnecting" | "closed"
// notifications.notifications : les N dernières, du plus ancien au plus récent
// notifications.error : texte d'échec de découverte, jamais une rejection non gérée
notifications.close(); // ferme le flux, idempotent
```

Le flux est créé une fois par ensemble d'options sémantiques (`baseUrl`,
racine, nom, encodage, signal hôte ; `query` et `reconnect` voyagent sous une
clé sérialisée pour qu'un littéral frais n'ouvre pas un nouveau flux à chaque
rendu) et fermé au démontage ou au changement d'options. Un signal hôte passé
dans les options ferme le flux ; les messages reçus après fermeture sont
ignorés. Les échecs de découverte ressortent dans `error` en texte — le hook ne
rejette jamais.

## 6.5 Schéma RESTCONF complet (`useYangRestconfSchema`, roadmap Stage 8.4)

Un hook qui encapsule le pipeline §9 en un seul appel : découverte de la racine
(10.2.2), détection du format de librairie (10.2.3), chargeur, features et
déviations (10.2.1), compilation et `findSchemaLibraryMismatches`. Le tout se
joue dans un effet ; les ensembles d'options sémantiques voyagent sous des clés
sérialisées, donc un littéral frais ne relance pas la compilation à chaque
rendu — fini de garder stable la fabrique `compile` de `YangProvider`. Les
facteurs hôtes (`fetchImpl`, `parseXml`, `schemaSource`, `schemaUrlTemplate`)
sont des identités : gardez-les stables (module ou `useCallback`), comme la
fabrique `compile`.

```ts
import { useYangRestconfSchema } from "yang-browser-engine/react";

const yang = useYangRestconfSchema({
  baseUrl: "https://host",
  rootSource: rootYangText, // le module racine, possédé par l'hôte
});
// yang.status : "loading" | "ready" | "error"
// ready : yang.schema : CompiledYangSchema, yang.inventory, yang.mismatches, yang.diagnostics
```

`libraryResource` vaut `"auto"` par défaut (détection via
`yang-library-version`, repli `modules-state` sur 404) ; passez une ressource
explicite pour court-circuiter la détection. `restconfRoot` épingle la racine
et saute la découverte. Les features de l'inventaire pilotent la compilation
(`enabledFeatures` dérivé, entrées `import` exclues) ; les modules de déviation
sont chargés comme racines — un module de déviation introuvable fait échouer le
hook plutôt que de compiler un schéma silencieusement incomplet. Les
diagnostics de résolution voyagent dans `diagnostics` (à inspecter — le hook ne
refuse pas la compilation) ; les diagnostics de compilation restent sur
`schema.diagnostics`. Les écarts de révision voyagent dans `mismatches` ; ils ne
déclenchent rien tout seuls — c'est à l'hôte de refuser ou d'avertir. Un signal
hôte passé dans les options arrête le run coopérativement ; le hook reste alors
dans son état courant. Pour nourrir `YangProvider`, passez `schema` dès que le
hook est `ready` : le provider n'a plus qu'à exposer un schéma déjà compilé.

## 6.6 Souscription dynamique (`useRestconfSubscription`, roadmap Stage 8.4)

Un hook pour la ressource de souscription dynamique (§9, `createRestconfSubscription`) : un cycle de vie sûr sous les double effets de StrictMode, les quatre états de vie, un tampon borné des notifications brutes et des notifications d'état RFC 8639 §2.7, les échecs d'établissement ressortis en texte et la fermeture par signal hôte. La souscription précédente est morte dès que la session est perdue : `subscriptionId` et `uri` se vident à chaque réétablissement et reviennent à la prochaine ouverture.

```ts
import { useRestconfSubscription } from "yang-browser-engine/react";

const subscription = useRestconfSubscription({
  client,
  stream: "NETCONF",
  bufferSize: 20, // défaut 50 — concerné d'affichage, ne rouvre jamais la souscription
});
// subscription.state : "connecting" | "open" | "reconnecting" | "closed"
// subscription.notifications : les N dernières trames brutes, du plus ancien au plus récent
// subscription.stateChanges : les N dernières notifications d'état — type, eventTime, data
// subscription.error : texte d'échec d'établissement ou de GET, effacé à la prochaine ouverture
// subscription.subscriptionId / subscription.uri : identité courante, vide pendant une session perdue
subscription.close(); // annule le GET + delete-subscription ; idempotent
```

La souscription est créée une fois par ensemble d'options sémantiques (`client`, `stream`, dates, encodage, racine, credentials, facteur `fetchImpl`, signal hôte ; `filter`, `reconnect` et les en-têtes statiques voyagent sous une clé sérialisée pour qu'un littéral frais n'ouvre pas une nouvelle souscription à chaque rendu ; les en-têtes fournisseurs voyagent par identité) et fermée au démontage ou au changement d'options. Un signal hôte passé dans les options déclenche la même fermeture complète ; les trames reçues après fermeture sont ignorées. Les notifications d'état (`subscription-started`, `-modified`, …) ressortent dans `stateChanges` et ne passent jamais par `notifications`. Le facteur `client` est une identité : gardez-le stable (module ou `useMemo`), comme la fabrique `compile` de `YangProvider`.

## 6.7 Validation d'un corps GET (`useValidatedGetBody`, roadmap Stage 8.4)

Un hook pour valider un corps de réponse GET sans bloquer l'interface : il transforme le corps RFC 7951 en document (adaptateur `yangJsonToDocument`, l'XML est produit dans la tâche) puis le valide via `createYangRunner` — worker quand il est disponible, repli identique sur le thread principal sinon. Un verdict invalide est des **données**, jamais une erreur : il ressort dans `result` avec le statut `done`.

```ts
import { useValidatedGetBody } from "yang-browser-engine/react";

const validation = useValidatedGetBody({
  schema: compiledSchema,
  body: responseBody, // corps RFC 7951 — un seul nœud de données en tête
});
// validation.status : "idle" | "running" | "done" | "error" | "cancelled"
// validation.result : verdict — status "valid" | "invalid" | "indeterminate", issues
// validation.error : texte d'échec — parser manquant, adaptateur, erreur du runner
validation.cancel(); // annule la tâche ; idempotent
```

Une validation par ensemble d'options sémantiques : le corps voyage sous une clé sérialisée (un littéral frais à contenu identique ne relance pas la tâche à chaque rendu), le schéma voyage par identité (grand objet — gardez-le stable, module ou `useMemo`), `worker` et `parseXml` voyagent par identité, `includeState` et `deadlineMs` sont des primitives, et le signal hôte déclenche l'annulation. Au démontage la tâche est annulée et aucun résultat périmé n'atteint l'écran. Sans `parseXml` et sans `DOMParser` (hors navigateur), le hook ressort une erreur nommant le problème au lieu de planter.

## 6.8 État d'URL sans Suspense (`useYangLocation`, roadmap Stage 10.5)

Un hook pour porter le chemin du nœud de données sélectionné dans l'URL — sans `useSearchParams` ni sa frontière `<Suspense>`, sans routeur, sous n'importe quel `basePath`. Il lit et écrit `window.location` et écoute `popstate` et `hashchange` ; l'écriture empile une entrée d'historique (le bouton retour visite les sélections précédentes). L'état est le chemin du nœud de données tel que `parseRestconfDataPath` le parse — premier segment qualifié du module, clés encodées en pourcentage — jamais l'URL complète : l'origine et la racine vivent dans la configuration d'exécution (voir NEXTJS.md), pas ici.

```ts
import { useYangLocation } from "yang-browser-engine/react";

const location = useYangLocation();
// location.path : le chemin du nœud — ex. "round:site/device=a%2Fb,7" — null si rien de sélectionné
location.setPath("round:site/device=a%2Fb,7"); // empile une entrée ; retour visite la sélection précédente
location.setPath(null); // efface l'état
```

Deux modes, sélectionnables via `{ mode }` (défaut `"hash"`) :

- **`hash`** (défaut) — tout le fragment EST l'état, sans clé ; les ancres intra-page sont cédées à l'état du chemin (voir NEXTJS.md). Le fragment survit aux redirections par MUST (RFC 7231 §7.1.2) et n'atteint jamais un serveur (RFC 7230 §5.3.1).
- **`search`** — l'état voyage sous la clé namespacée `yang-path`, pour qu'un état de requête non lié ne collisionne pas ; les autres paramètres sont préservés.

Le round-trip est garanti : l'état écrit relu donne les mêmes segments via `parseRestconfDataPath` (premier segment qualifié du module, clés décodées — contrat du corpus 10.1.4, clés contenant `/`, `,`, `%` et guillemets). Hors navigateur le hook ressort `path: null` et `setPath` est un no-op.

## 6.9 Balise auto-widget (`yangFieldSpec`, `useYangField`, `<YangField>`, roadmap Stage 10.4.11)

Une seule balise native pour un nœud adressable par chemin — un `FormField.path` ou un `FormModel.choices[].path`, les mêmes chaînes que la machinerie instance-identifier et `error-path` échangent. `yangFieldSpec` (cœur, barre principale) décide du widget à partir du type YANG résolu et transporte les données de contrainte ; `useYangField` et `<YangField>` (sous-chemin React) rendent ce widget en éléments natifs — zéro style, pas de kit d'UI : le hôte possède la mise en page et l'apparence. Un prop `className` est transmis tel quel au contrôle émis (ou au `<fieldset>` des widgets de groupe) pour que l'hôte puisse l'habiller sans quitter la balise. C'est l'exception délibérée à la couche headless (décision utilisateur 2026-12-08).

```ts
import { yangFieldSpec } from "yang-browser-engine";

const spec = yangFieldSpec(model, "/count");
// spec.widget : "switch" | "presence" | "radio-group" | "select" | "checkbox-group" | "number" | "text" | "unsupported"
// spec.min / spec.max : intersection effective des couches de plage, un seul intervalle sinon absent
// spec.pattern / spec.minLength / spec.maxLength : traduction JS du pattern unique non inversé ; bornes de longueur effectives
```

```ts
import { createElement } from "react";
import { YangField, useYangField } from "yang-browser-engine/react";

// Contrôlée : le hôte garde la valeur, la balise n'en possède pas d'état.
createElement(YangField, { model, path: "/count", value, onChange: setValue });
// useYangField(model, path, { radioThreshold }) : le même spec, mémorisé — pour les hôtes qui rendent eux-mêmes.
```

Correspondance (RFC 7950) : `boolean` → interrupteur (`role="switch"`) ; `enumeration` → radio-group si le nombre d'options est ≤ `radioThreshold` (défaut 4) sinon select ; `bits` → checkbox-group, une case par bit, dans l'ordre de position RFC 6991 ; `int8/16/32` et `uint8/16/32` → champ numérique (`<input type="number">`) avec bornes effectives ; `int64/uint64/decimal64` → texte avec `inputMode` numérique/décimal (leur espace de valeurs dépasse IEEE-754 — jamais `type="number"`) ; `string`/`binary` → texte avec pattern traduit et bornes de longueur effectives (binaire : aucune borne de caractères — son unité est l'octet) ; `union`/`leafref`/`identityref`/`instance-identifier` → texte ; `empty` → présence (case à cocher émettant `[null]` ou `undefined`) ; tout le reste/non résolu → `unsupported` (champ désactivé portant le type et la raison). Les couches de contrainte multiples ou illisibles omettent les bornes DOM plutôt que de les élargir ; le contrôle autoritaire reste `validateFormValue`.

Un chemin nommant une entrée de `model.choices` rend un **sélecteur de cas** (radio-group ou select sur les cas) dont la sélection voyage via le `ActiveCases` du hôte, jamais via les `FormValues` ; une case non obligatoire propose un « none » explicite (désélection), une obligatoire n'en propose pas. Les leaf-lists restent une valeur par instance : le hôte monte une balise par instance (via `listEntryValues` / `withListEntry`) — pas de chrome d'ajout/suppression. Un chemin inconnu rend `null` — jamais un verdict deviné.

## 6.10 Liste paresseuse (`useRestconfTree`, roadmap Stage 10.4.9)

`useRestconfTree` lit une liste **paresseusement** : une lecture de liste (`fields=<liste>(<clés…>)` sur la ressource parente — jamais sur la liste elle-même, et jamais `depth=1` qui n'énumère pas les entrées, RFC 8040 §4.8.2/§B.3.2) puis, à la demande, une lecture par entrée. Les options littérales voyagent par clés sérialisées, `client` et `schema` par identité ; chaque lecture porte son propre `AbortController` ; le signal hôte est honoré ; le mode strict et le démontage sont sûrs.

```ts
import { useRestconfTree } from "yang-browser-engine/react";

const { status, entries, refreshList, expand, collapse, refresh } = useRestconfTree({
  client,
  schema,
  parentPath: [{ module: "probe", name: "top" }],
  list: "items",
});
```

Chaque entrée porte ses clés alignées sur l'ordre des instructions `key`, un statut (`complete` ou `incomplete` — une entrée dont une clé manque n'est jamais réparée, son `id` est `undefined`) et un `expansion` (`collapsed` par défaut ; `loading` pendant la lecture ; `expanded` avec le corps et les en-têtes `ETag`/`Last-Modified` mis en cache ; `error` ou `gone` en cas d'échec, le 404 étant typé `gone`). `expand` lit toujours frais ; `collapse` ramène l'état à `collapsed` **en gardant** le cache ; `refresh` ré-lit et remplace le cache ; `refreshList` ré-lit la liste, conserve les expansions des entrées survivantes (en effaçant leurs en-têtes conditionnels) et oublie celles des entrées disparues. Une expansion sur un identifiant inconnu est un no-op — jamais d'envoi. Une lecture de liste refusée par le serveur (400 `invalid-value` sur `fields`, capacité optionnelle §5.1) remonte comme `RestconfListingUnsupportedError` nommant le paramètre rejeté. Les listes sans `key` ne sont pas énumérables : le hook les refuse à la construction de la requête.

Au cœur, `createRestconfListingRequest` construit cette lecture (cible la ressource parente, `fields=<liste>(<clés…>)`, identifiants qualifiés quand §3.5.3.1 le requiert) et `readRestconfListEntries` décode la réponse en entrées (clés alignées sur l'ordre des instructions `key`, statut `complete`/`incomplete` — jamais réparé) ; le hook les assemble, le cœur les expose séparément pour les hôtes non-React.

## 7. Arbre accessible et contraintes XPath

Les expressions `must`/`when` compilent et s'évaluent contre un **arbre
accessible** : un document annexe où le moteur projette vos données selon le
contexte voulu (datastore de configuration, datastore d'état, entrée/sortie de
`rpc`/`action`) avec les valeurs par défaut en place. L'option `operation`
complète le contexte pour les contextes d'opération (`rpc-input`,
`rpc-output`, `action-input`, `action-output`).

```ts
import { buildAccessibleTree, createConstraintEvaluator } from "yang-browser-engine";

const tree = buildAccessibleTree(schema, instanceDoc, { context: "datastore-config" });
// contextes d'opération : { context: "rpc-input", operation: "shutdown" }

const evaluator = createConstraintEvaluator(schema);
const probe = instanceDoc.querySelector("interface");
if (probe) {
  for (const constraint of evaluator.evaluateNode(probe)) {
    console.log(`${constraint.kind} ${constraint.status} : ${constraint.expression}`);
  }
}
tree.document;    // le document projeté (défauts inclus)
tree.contextNode; // le noeud de contexte pour l'évaluation XPath
```

Un XPath qui ne peut pas être évalué (fonction manquante, erreur d'arbre)
produit le statut `indeterminate` avec le motif — jamais un silence.

### 7.1 Montages de schéma (RFC 8528)

Un nœud marqué `mount-point` est validé comme son propre schéma, dans un
**jail** : le moteur copie l'instance de mount-point dans un document synthétique
et valide ce sous-arbre avec le schéma monté (structure, `mandatory`,
`must`/`when`, leafref ; les chemins absolus s'ancrent au mount point). Le schéma
monté arrive par un **provider injecté par l'hôte** — jamais par un fetch dans le
cœur — et répond de façon **synchrone** :

```ts
import { validateDataTree } from "yang-browser-engine";

const mounts = {
  // schéma déjà compilé et mis en cache par l'hôte — voir la section 9.2 ter et quater
  resolveMountedSchema: () => ({ schema: mountedSchema, config: true }),
};
const verdict = validateDataTree(schema, document, { mounts });
```

Les verdicts de la règle (d) vivent dans ce contrat : pas de réponse →
`pending.schema-mount-unavailable` (indéterminé, jamais invalide) ; réponse
`undefined` → `schema-mount-void` (l'instance ne doit contenir que des données
définies par le schéma parent, RFC 8528 §3.3) ; réponse avec `config: false` →
le sous-arbre est validé en mode état (masqué sous `includeState: false`, pas de
`mandatory`). Les montages imbriqués récurse (bornés par `deadlineMs`/`signal`,
sains vis-à-vis des cycles) et `parent-reference` n'élargit l'arbre accessible
qu'à l'évaluation XPath — jamais à la validation structurelle ni à RESTCONF.

À la frontière, `deref()` et `instance-identifier` traversent dans les deux
sens : monté → parent via le graft (le `must` A.3 reste `valid`) ; parent →
monté rapporté `pending.schema-mount-boundary` (indéterminé, jamais `valid`) ;
les formes absolues et relatives dans le jail s'ancrent sur le wrapper synthétique
(le nœud virtuel de l'évaluateur). Pour préparer tout cela depuis RESTCONF, voir
§9.2 ter et §9.2 quater.

## 8. Adapter du JSON (RFC 7951) aux documents XML

Pour parler à un serveur RESTCONF il faut dé/sérialiser le JSON `iana-.+
yang-data` en arbres XML et revenir. L'adaptateur règle les pièges connus:
entiers 64 bits et `decimal64` en chaînes (`int64`/`uint64` JS-safe),
`leaf-list` vide représenté `[null]`, `bits` en chaîne séparée par espaces,
`identityref` qualifié par le module, noms qualifiés uniquement aux
changements d'espace de noms.

```ts
import {
  documentToYangJson,
  parseYang,
  yangJsonToDocument,
  YangJsonError,
} from "yang-browser-engine";

const tree2 = yangJsonToDocument(schema, await fetch("/restconf/data/x").then((r) => r.json()), {
  document: new DOMParser().parseFromString("<x/>", "text/xml"),
});

const roundTrip = documentToYangJson(schema, tree2);
JSON.stringify(roundTrip);
```

L'adaptateur remplace le documentElement du document passé en option (un
document presque vide suffit ; l'option attend exactement
`{ document: Document }`). Toute violation de forme est une `YangJsonError`
portant le **chemin JSON** du membre fautif — le corps du serveur est refusé
explicitement, jamais interprété approximativement.

## 9. RESTCONF : chargement de schéma, librairie et requêtes

**Transport et authentification restent du ressort du serveur et de l'hôte.**
RFC 8040 §2.1 et RFC 8650 §3.1 imposent que la session HTTP soit établie sur
TLS ; le moteur ne voit qu'une `baseUrl` et ne peut ni vérifier ni imposer ce
choix — il ne refuse ni n'avertit une origine `http:`, et ne fournit aucune
méthode d'authentification (bearer, basic, cookies, mTLS… : trop de modes).
C'est au serveur de sécuriser la ligne et à l'hôte de fournir les en-têtes ou
les cookies via le `headers`/`credentials` du client (§9.4) ou le `headers` du
flux de notifications (§9.6). Une page HTTPS ne peut pas appeler un endpoint
RESTCONF en HTTP simple (contenu mixte) — voir `NEXTJS.md`.

### 9.0 Trouver la racine RESTCONF (RFC 8040 §3.1)

Avant tout autre accès, un client détermine où vit l'API RESTCONF : il lit
`/.well-known/host-meta` (`Accept: application/xrd+xml`) et prend le `href` du
`<Link rel='restconf'>` de l'XRD. `discoverRestconfRoot({ baseUrl, fetchImpl?, parseXml? })` fait cela et retourne la racine (ex. `/top/restconf`). Quand la découverte ne peut pas s'exécuter — réseau coupé, réponse non-OK, XML illisible, aucun lien `restconf` — elle retourne `/restconf` (repli documenté) ; deux liens `restconf` ou un `href` d'une autre origine sont des violations du serveur et lèvent une erreur au lieu d'être devinés. Le `parseXml` est injectable pour les hôtes hors navigateur ; sans lui, le navigateur `DOMParser` est utilisé. Avertissement CORS : dans un navigateur, la requête host-meta est cross-origin dès que la page et le serveur diffèrent — elle est bloquée sauf en-têtes CORS permissifs, et la découverte retombe alors sur `/restconf` ; un hôte derrière une racine personnalisée doit fixer la racine explicitement.

```ts
import { discoverRestconfRoot } from "yang-browser-engine";

const root = await discoverRestconfRoot({ baseUrl: "https://host" });
const loader = createRestconfModuleLoader({ baseUrl: "https://host", restconfRoot: root });
```

### 9.1 Charger les modules depuis le serveur

Un serveur RESTCONF expose sa librairie de schémas
(RFC 8040 `ietf-yang-library:modules-state`) avec des `location` par module.
`createRestconfModuleLoader` en fait un **chargeur compatible
`resolveModuleSet`** : le pipeline du §2 reste le même, seul le transport
change.

```ts
import { createRestconfModuleLoader, resolveModuleSet, parseYang } from "yang-browser-engine";

const restconfLoader = createRestconfModuleLoader({
  baseUrl: "https://host",                 // origine du serveur
  restconfRoot: "/restconf",               // racine RESTCONF, défaut
  libraryResource: "ietf-yang-library:modules-state",
});

const rootModule = parseYang(rootSource);
const set2 = await resolveModuleSet([rootModule], restconfLoader, {
  budget: { maxModules: 200, maxSourceCharacters: 8_000_000, deadlineMs: 30_000 },
});
```

Passer `libraryResource: "auto"` délègue le choix du format au serveur : le chargeur lit `{racine}/yang-library-version` (RFC 8040 §3.3.3) et choisit `ietf-yang-library:yang-library` (révision ≥ 2019-01-04, RFC 8525) ou `ietf-yang-library:modules-state` (plus ancien, RFC 7895) ; une réponse 404 retombe sur `modules-state`, toute autre panne de détection (réseau, statut non-OK, feuille absente) remonte dans les diagnostics au lieu d'être devinée. La détection n'est faite qu'au premier accès et n'est jamais déclenchée pour une valeur explicite.

Une source de schéma injectée complète le chargeur : `schemaSource(module)` est appelée avec `{ name, revision?, namespace? }` après la `location`/`schema` annoncée par le serveur et avant la sonde `yang?module=` ; elle renvoie le texte YANG (gagne sur toutes les sondes) ou `undefined` pour laisser passer ; une exception remonte comme diagnostic du module-set, jamais comme crash. L'hôte possède l'authentification et le cache. L'ordre complet est : `location`/`schema` → `schemaSource` → `schemaUrlTemplate` → sonde `yang?module=` → indisponible.

Optionnellement, `getSchema: true` active le repli RFC 6022 `get-schema` entre `schemaUrlTemplate` et la sonde `yang?module=` : le chargeur envoie un POST sur `{racine}/operations/ietf-netconf-monitoring:get-schema` avec `identifier` (nom du module), `version` (révision de l'entrée, si connue) et `format: "yang"`, et lit le texte YANG depuis la sortie `data` (`anyxml`) de l'enveloppe `ietf-netconf-monitoring:output`. Le repli n'est actif que si la librairie liste `ietf-netconf-monitoring` comme implémenté (conformité autre qu'`import`) — la détection vient des données, jamais d'un simple drapeau. Une réponse 404/405/501 ou une sortie illisible rend la source indisponible : le module n'est pas chargé et le diagnostic nomme `get-schema` ; aucune exception ne sort du chargeur.

```ts
import { createRestconfModuleLoader } from "yang-browser-engine";

const loader = createRestconfModuleLoader({
  baseUrl: "https://host",
  getSchema: true,
});
```

Le chargeur enregistre les entrées de librairie au premier accès (une seule
requête `modules-state`) puis charge chaque module via son `location`. La méthode
`inventory()` exposée par le chargeur répond à la même promesse mise en cache —
un seul aller-retour sert à la fois le chargement et les features, déviations ou
écarts de révision (10.2.1, 10.2.2), au lieu d'une seconde requête. Les option
`fetchImpl` et `signal` permettent l'injection de test et l'annulation
coopérative. `baseUrl` est l'**origine** du serveur partout : la
racine RESTCONF vit dans `restconfRoot` (défaut `/restconf`) pour le chargeur
et le flux de notifications, tandis que le client n'a pas d'option de racine —
les chemins produits par les constructeurs la portent déjà. Un `baseUrl` qui
se termine encore par la racine (`https://host/restconf`) fonctionne jusqu'à la
prochaine majeure avec une note de dépréciation unique ; la branche de repli
`yang?module=` suit l'origine, pas la racine.

### 9.1 bis Suivre les changements de schéma à l'exécution

`readYangLibraryId(client, { libraryResource?, restconfRoot? })` lit l'identifiant du schéma servi — `content-id` (RFC 8525, `yang-library`) ou `module-set-id` (RFC 7895, `modules-state`) — et retourne `{ id, flavour }` ; `libraryResource: "auto"` (défaut) détecte le format via `yang-library-version` comme le chargeur. `watchYangLibrary(client, { intervalMs?, libraryResource?, restconfRoot?, initialId?, onChange, onError?, signal? })` interroge à intervalle (défaut 60 000 ms, plancher 1 000 ms) et appelle `onChange({ previous, current, flavour })` uniquement sur une différence ultérieure ; sans `initialId`, la première interrogation établit silencieusement la référence, avec `initialId` elle signale immédiatement une différence ; une interrogation en échec va dans `onError` sans être rapportée comme changement et conserve la référence. Renvoie une fonction d'arrêt, aussi liée à `signal` ; aucune interrogation ne chevauche une autre.

```ts
import { watchYangLibrary } from "yang-browser-engine";

const stop = watchYangLibrary(client, {
  initialId: embeddedContentId,
  onChange: ({ previous, current }) => recompile(current),
  onError: (error) => console.warn("poll failed", error),
});
// Arrêter avec la fonction renvoyée ou via un AbortController
```

Optionnellement, `trigger` active un déclencheur de notification : le client
s'abonne au flux NETCONF via `createRestconfNotificationStream` et relance
immédiatement la lecture de l'identifiant dès qu'une notification de librairie
arrive, au lieu d'attendre le prochain intervalle. Le déclencheur prend ses
précédents propres — `baseUrl` (origine du serveur), `restconfRoot?`,
`fetchImpl?`, `createEventSource?`, `encoding?` et `notifications?` (noms nus,
défaut : `yang-library-change` et `yang-library-update`) — car l'origine n'est
pas exposée par le client. La charge utile n'est jamais fiée : chaque
notification correspondante relance une lecture fraîche et la comparaison
habituelle ; une découverte en échec dégrade silencieusement vers le polling ;
`trigger: false` désactive explicitement le déclencheur.

```ts
import { watchYangLibrary } from "yang-browser-engine";

const stop = watchYangLibrary(client, {
  initialId: embeddedContentId,
  onChange: ({ previous, current }) => recompile(current),
  trigger: { baseUrl: "https://host" },
});
```

### 9.2 Auditer les révisions (schéma embarqué vs serveur)

Avant de faire confiance à un schéma précompilé invoqué côté navigateur,
comparez-le avec la librairie du serveur :
`yangLibraryInventory(payload)` accepte une charge utile `modules-state` ou
`yang-library`, et `findSchemaLibraryMismatches(schema, inventory)` liste les
écarts.

```ts
import {
  deserializeCompiledSchema,
  findSchemaLibraryMismatches,
  yangLibraryInventory,
} from "yang-browser-engine";

const artifact = await fetch("/schema/yang-schema.json").then((response) => response.json());
const embedded = deserializeCompiledSchema(artifact);
const library = yangLibraryInventory(await fetch("/restconf/data/ietf-yang-library:modules-state").then((r) => r.json()));
const mismatches = findSchemaLibraryMismatches(embedded, library);
for (const gap of mismatches) {
  console.warn(`${gap.name} (${gap.kind}) : schéma=${gap.schemaRevision ?? "—"} serveur=${gap.libraryRevision ?? "—"}`);
}
if (mismatches.length > 0) throw new Error("schéma et serveur divergent : refusez la session");
```

`SchemaRevisionMismatch.kind` vaut `only-in-schema`, `only-in-library` ou
`different-revision` (les deux révisions sont alors nommées) ; une
correspondance exacte ne produit aucune entrée, et les modules `import` du
serveur ne sont jamais signalés. Rejeter la session en cas d'écart évite de valider des données
contre un schéma que le serveur ne reconnait pas.

### 9.2 bis Features et déviations (librairie → compilation)

Les lignes de librairie listent les features supportées et les modules de
déviation utilisés par le serveur. `compileInputsFromInventory(inventory)`
transforme l'inventaire en entrées de compilation : un ensemble plat
`module:feature` pour `compileYangModules` (`enabledFeatures` — les entrées
`import` sont exclues) et la liste des modules de déviation à charger à côté
des modules `implement` (dédupliquée, dans l'ordre de première apparition ;
les auto-références sont conservées — c'est au compilateur de juger). Le
chargement lui-même reste au host : les noms sont répondus, jamais récupérés.

```ts
import { compileInputsFromInventory, compileYangModules, resolveModuleSet, parseYang } from "yang-browser-engine";

const inputs = compileInputsFromInventory(library);
const deviationModules = [];
for (const name of inputs.deviationModules) {
  const document = await restconfLoader.loadModule(name);
  if (document) deviationModules.push(typeof document === "string" ? parseYang(document) : document);
}
const set = await resolveModuleSet([parseYang(rootSource), ...deviationModules], restconfLoader);
const schema = compileYangModules(set, { enabledFeatures: inputs.enabledFeatures });
```

Limite assumée : les noms de features sont non qualifiés dans la librairie ;
ils sont attribués au module de l'entrée (une feature définie dans un
sous-module inclus est donc clé par le module parent).

### 9.2 ter Compiler le schéma d'une instance montée

`compileMountedSchema(inventory, options)` encapsule ce pipeline pour une
instance de mount-point : il récupère la source de chaque module `implement`
depuis son `location` de librairie (les modules de déviation inclus, en racines),
résout la clôture transitive avec un chargeur « location-only » et remet le jeu
au compilateur avec les entrées de 10.2.1. Il répond
`{ status: "compiled", schema }` — les diagnostics de compilation restent sur
`schema.diagnostics` pour le host — ou `{ status: "unavailable", reason }`
quand une racine n'a pas de `location`, ne peut être récupérée ou parsée, ou
quand la résolution signale un diagnostic ; il n'invente jamais de schéma.

```ts
import { compileMountedSchema, createMountedSchemaCache } from "yang-browser-engine";

const cache = createMountedSchemaCache();
const result = await compileMountedSchema(inventory, {
  baseUrl: "https://host/restconf",
  kind: "shared-schema",
  id: library.id,          // content-id ou module-set-id
  cache,
});
if (result.status === "unavailable") console.warn(result.reason);
```

Le cache de la règle (c) répond par URL de base + `content-id`/`module-set-id`
pour un montage `shared-schema`, et par URL de base + chemin d'instance + id
pour un montage `inline` (un même id ne garantit pas des contenus égaux en
inline — le chemin reste dans la clé). Sans id, ou pour un montage inline sans
chemin d'instance, il n'y a pas de cache honnête : chaque appel compile. Les
diagnostics de compilation ne sont pas traités comme une échec — le host les
inspecte sur `schema.diagnostics`.

### 9.2 quater Préparer les montages pour la validation

`prepareSchemaMounts(options)` encapsule tout ce pipeline pour une document
opérationnel chargé : il lit `/schema-mounts` (2.9.1), découvre les instances
de mount-point (2.9.2), lit la librairie de chaque instance (2.9.3) et la
compile (2.9.4), puis répond un **provider synchrone** et un rapport par
instance. C'est ce provider qu'on passe à `validateDataTree` dans l'option
`mounts`.

```ts
import { prepareSchemaMounts, validateDataTree } from "yang-browser-engine";

const prepared = await prepareSchemaMounts({
  client, schema, document,
  baseUrl: "https://host/restconf",
});
for (const verdict of prepared.report) {
  if (verdict.status !== "compiled") console.warn(`${verdict.key}: ${verdict.reason}`);
}
const verdict = validateDataTree(schema, document, { mounts: prepared.provider });
```

Les verdicts de la règle (d) vivent ici : pas d'entrée `/schema-mounts` →
`void` (le provider répond `undefined`, le moteur signale `schema-mount-void`) ;
une instance illisible ou incompilable → `unavailable` (le provider répond un
thenable, que le validateur synchrone traduit en
`pending.schema-mount-unavailable` — indéterminé, jamais invalide). `config` et
`parent-reference` (avec la carte de namespaces) sont copiés dans chaque
`MountedSchemaResult`. Granularité du provider : une réponse par nœud de
mount-point — un montage `shared-schema` sert toutes les instances (un seul
compilé par `content-id`), un montage `inline` ne sert qu'une mount point à une
seule instance ; plusieurs instances inline répondent `unavailable` plutôt que
de servir un schéma deviné.

Depuis 2.9.6, la préparation est bornée et annulable : un seul `signal` traverse
tout le pipeline (`/schema-mounts`, chaque sonde de librairie, chaque fetch de
schéma) et rejette immédiatement dès son abort — les retries viennent des règles
du client (GET idempotents, configurées à la création du client) ; les fetch de
sources de modules sont de simples GET et n'ont pas de retry. Une librairie
`shared-schema` n'est lue qu'une fois par mount point (toutes les instances
doivent porter le même `content-id` — RFC 8528 §3.3), avec repli sur des lectures
par instance si la lecture ancrée échoue. `maxInstances` borne le nombre de
lectures de librairie effectuées — les instances `void` ou sans chemin n'en
consomment aucune — et les instances au-delà du budget sont rapportées
`unavailable` avec le budget nommé, jamais servies :

```ts
import { prepareSchemaMounts, validateDataTree } from "yang-browser-engine";

const controller = new AbortController();
const prepared = await prepareSchemaMounts({
  client, schema, document,
  baseUrl: "https://host/restconf",
  signal: controller.signal,
  maxInstances: 25,
});
const verdict = validateDataTree(schema, document, { mounts: prepared.provider });
```

### 9.3 Construire les requêtes (sans les envoyer)

Les constructeurs de requêtes produisent des `RestconfDataRequest` /
`RestconfRpcRequest` avec `method`, `path` (URL-échappée), `headers`
(`Accept`/`Content-Type` `application/yang-data+json`) et `body?`. La
bibliothèque ne fait jamais de fetch pour vous : vous envoyez le request avec
votre client HTTP. Les chemins utilisent des segments de schéma
(`YangPathSegment { module, name, keys?, leafListValue? }`) ; le nom de module
ne répète que quand l'espace de noms change (RFC 8040 [§3.5.3]).

```ts
import {
  createRestconfGetRequest,
  createRestconfSetRequest,
  createRestconfAddRequest,
  createRestconfUpdateRequest,
  createRestconfDeleteRequest,
} from "yang-browser-engine";

const path = [
  { module: "acme-router", name: "interfaces" },
  { module: "acme-router", name: "interface", keys: [{ name: "name", value: "eth0" }] },
];

const read = createRestconfGetRequest(path);        // GET  /restconf/data/acme-router:interfaces/interface=eth0
const replace = createRestconfSetRequest(path, {    // PUT — remplace la ressource
  module: "acme-router",
  name: "interface",
  data: { name: "eth0", speed: 10000 },
});
const create = createRestconfAddRequest([{ module: "acme-router", name: "interfaces" }], {
  module: "acme-router",
  name: "interface",
  data: { name: "eth1", speed: 1000 },
});                                                  // POST — ajoute une entrée
const patch = createRestconfUpdateRequest(path, { module: "acme-router", name: "interface", data: { speed: 10000 } });
const remove = createRestconfDeleteRequest(path);    // DELETE

const send = (request) => fetch(request.path, {
  method: request.method,
  headers: request.headers,
  ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
});
```

Les paramètres de requête (RFC 8040 `content`, `depth`, `fields`, `filter`, …)
passent dans l'argument `query` optionnel de chaque constructeur.

Pour produire ces corps directement depuis vos valeurs de formulaire :
`formValuesToRestconfBody(model, values)` assemble le corps RFC 7951
module-qualifié (entiers 32 bits en nombres, 64 bits/`decimal64` en chaînes,
`empty` `[null]`, `bits` séparés par espaces, entrées de liste à partir de
tableaux d'enregistrements ordonnés), `formInputToRestconfBody(operation,
values)` l'objet d'entrée d'un RPC, et `formPathToYangPathSegments(path,
module, { listKeys, leafListValue })` traduit un `FormField.path` (marqueurs
`[*]`) en segments pour les constructeurs ci-dessus — refus explicite d'une
liste sans ses valeurs de clés. Les conventions d'encodage sont celles du §8
et le test d'aller-retour (`tests/forms-restconf.test.ts`) verrouille
l'équivalence avec `documentToYangJson`.

**NE PAS redéfinir les réponses ici**: lire une réponse se fait avec
`readRestconfData(response, module, name)`, qui extrait le membre
module-qualifié attendu d'un corps JSON :

```ts
import { readRestconfData } from "yang-browser-engine";

const interface2 = readRestconfData(await (await send(read)).json(), "acme-router", "interface");
interface2.speed;
```

### 9.4 RPC et datastore NMDA

Les `rpc` d'un module deviennent des `FormRpcOperation` dans le modèle de
formulaire (§5) ; `createRestconfRpcRequest` produit la requête POST RFC 8040
avec l'entrée enveloppée, et `readRestconfRpcOutput` déballe la sortie.
Côté NMDA (RFC 8527), les requêtes ciblent un datastore module-qualifié via
`createRestconfDatastoreRequest` / `nodeToRestconfDatastorePath`, et
`createRestconfNmdaProbeRequest` sonde la disponibilité du datastore
`operational` avec une simple requête `HEAD`.

```ts
import {
  createRestconfDatastoreRequest,
  createRestconfNmdaProbeRequest,
  createRestconfRpcRequest,
  nodeToRestconfDatastorePath,
  nodeToRestconfDataPath,
  nodeToXPath,
  readRestconfRpcOutput,
} from "yang-browser-engine";

const shutdown = model.operations.find((operation) => operation.name === "shutdown")!;
const rpcRequest = createRestconfRpcRequest(shutdown, { reason: "maintenance" });
// POST /restconf/operations/acme-router:shutdown  body { "acme-router:input": { reason: "maintenance" } }

const rpcResponse = await send(rpcRequest);         // à adapter : méthode, headers, body
const output = readRestconfRpcOutput(shutdown, await rpcResponse.json());
output?.status;

const operationalPath = nodeToRestconfDatastorePath("ietf-datastores:operational", path);
const probe = createRestconfNmdaProbeRequest();
const nmdatRequest = createRestconfDatastoreRequest("GET", "ietf-datastores:operational", path);

const xpath2 = nodeToXPath(root, path);             // /ar:interfaces/ar:interface[name='eth0'] (préfixes du module)
const restconfPath = nodeToRestconfDataPath(path);  // /restconf/data/…, identique à read.path
nodeToRestconfDataPath(path) === createRestconfGetRequest(path).path;
```

Les `action` d'un module sont invoquées sur la ressource de données qui les
contient (RFC 8040 §3.6) : `createRestconfActionRequest` produit la requête
POST vers `{+restconf}/data/<chemin parent>/<action>` — clés de liste comprises —
avec l'entrée enveloppée dans le module de l'action. Le chemin parent doit
correspondre structurellement aux ancêtres déclarés de l'action (les clés sont
fournies par instance) ; `createRestconfRpcRequest` refuse toute action.

```ts
import { createRestconfActionRequest } from "yang-browser-engine";

const rewind = model.operations.find((operation) => operation.name === "rewind")!;
// rewind vit sous /player/track — le chemin parent porte les clés de l'instance
const actionRequest = createRestconfActionRequest(rewind, [
  { module: "acme-player", name: "player" },
  { module: "acme-player", name: "track", keys: [{ name: "title", value: "midnight" }] },
], { seconds: 5 });
// POST /restconf/data/acme-player:player/track=midnight/rewind  body { "acme-player:input": { seconds: 5 } }
```

Les paramètres de requête sont typés et validés (RFC 8040 §4.8) : une faute de
frappe ou un paramètre sur la mauvaise méthode est refusé côté client, jamais
envoyé. `content` (`config`/`nonconfig`/`all`), `depth` (entier 1..65535 ou
`unbounded`), `fields` (expression de sélection), `with-defaults`
(`report-all`/`report-all-tagged`/`trim`/`explicit`), `filter`, `start-time` et
`stop-time` (date-and-time, vérification de format) sont acceptés sur GET/HEAD ;
`insert` (`first`/`last`/`before`/`after`) et `point` sur POST/PUT — `before` et
`after` exigent `point`, et `point` n'est accepté qu'avec `before` ou `after` ;
`with-origin` reste réservé au GET opérationnel. PATCH/DELETE et les requêtes
RPC/action n'acceptent aucun paramètre standard. Les extensions propriétaires
doivent porter le préfixe `x-`. `buildRestconfFields` assemble une expression
`fields` depuis une liste de sélections (chemins API reliés par `/`, sous-sélecteurs
en parenthèses, continuations `;`).

```ts
import { buildRestconfFields, createRestconfGetRequest, createRestconfAddRequest } from "yang-browser-engine";

const read = createRestconfGetRequest(path, "/restconf", {
  content: "config",
  depth: 2,
  fields: buildRestconfFields(["interface", "interface/ipv4"]),
});
// /restconf/data/…?content=config&depth=2&fields=interface%3Binterface%2Fipv4

const added = createRestconfAddRequest(parentPath, resource, "/restconf", { insert: "before", point: "/m:list/m:item=anchor" });
```

L'inverse des constructeurs existe : `parseRestconfDataPath(url, schema)` transforme une URI de ressource de données (absolue, chemin nu ou forme RFC 8527 `<root>/ds/<datastore>/data/…`) en segments — clés décodées selon le type déclaré (booléen, entier, décimal deviennent des valeurs JS, le reste reste une chaîne), qualification normalisée comme le constructeur (premier segment seulement). Les chemins d'opérations sont refusés. `parseLocationHeader(location, schema)` applique la même logique à l'en-tête `Location` d'une réponse POST/PUT (RFC 8040 §4.4.1).

```ts
import { parseLocationHeader, parseRestconfDataPath } from "yang-browser-engine";

const segments = parseRestconfDataPath("/restconf/data/acme-router:interfaces/interface=eth0", schema);
const created = parseLocationHeader(response.headers.get("Location")!, schema);
```

Quand le serveur refuse une édition, l'en-tête d'erreur porte un `error-path` (instance-identifier, RFC 8040 §7). `restconfErrorToFieldPath(model, errorPath)` le résout vers le champ du formulaire visé — chemin nu du champ plus une entrée par liste traversée (clés rapportées par le serveur, valeurs en chaînes) — ou retourne `undefined` quand le chemin ne se parse pas, vise un nœud non-champ ou ne correspond à aucun champ. Les chemins d'exemple du RFC (`/<prefix>:restconf/<prefix>:data/…`) sont acceptés.

```ts
import { restconfErrorToFieldPath, RestconfRequestError } from "yang-browser-engine";

try {
  await client.send(editRequest);
} catch (error) {
  if (error instanceof RestconfRequestError && error.errorPath) {
    const target = restconfErrorToFieldPath(model, error.errorPath);
    // target?.fieldPath → le champ à marquer ; target?.listEntries → les instances de liste visées
  }
  throw error;
}
```

Pour éditer de façon conditionnelle, `conditionalHeaders(response)` transforme l'`ETag` et le `Last-Modified` d'une lecture en `If-Match` et `If-Unmodified-Since` ; l'édition qui part avec ces en-têtes échoue bruyamment (412 typé) si la ressource a bougé entre la lecture et l'écriture.

```ts
import { conditionalHeaders } from "yang-browser-engine";

const read = await client.send(createRestconfGetRequest(path));
await client.send(editRequest, { headers: conditionalHeaders(read) });
```

Pour des éditions atomiques multi-nœuds, `createRestconfYangPatchRequest(edits, options)` construit un `PATCH` en `application/yang-patch+json` (RFC 8072) : chaque édition porte un `edit-id` unique, une opération (`create`, `delete`, `insert`, `merge`, `move`, `replace`, `remove`) et une cible — absolue commençant par `/` dont le premier nœud est de premier niveau pour la cible données (jamais `/` seul), ou `/` (la ressource visée elle-même) ou `/<enfant>…` pour une cible de configuration. `point` est requis pour `insert`|`move` avec `where` `before`|`after` et refusé sinon ; `where` n'existe que pour `insert`|`move` ; `value` est requis pour `create`|`merge`|`replace`|`insert` et refusé pour les autres. Le `patch-id` est obligatoire (traçabilité) ; `targetPath` vise une ressource de configuration (vide = racine données). Le plain PATCH reste la valeur par défaut. `readYangPatchStatus(body)` lit la réponse `yang-patch-status` : `patchId`, `ok` (vrai seulement si le wrapper porte `ok` et qu'aucune erreur globale ou par édition n'existe), `globalErrors` et `edits` (chaque édition porte son `edit-id`, son `ok` et ses erreurs typées) ; retourne `undefined` sans le wrapper.

```ts
import { createRestconfYangPatchRequest, readYangPatchStatus } from "yang-browser-engine";

const patch = createRestconfYangPatchRequest([
  { editId: "edit1", operation: "create", target: "/jb:song=Rope", value: { song: [{ index: 7 }] } },
], { patchId: "playlist-edit-1", comment: "Ajouter un titre" });
const response = await client.send(patch);
const status = readYangPatchStatus(response.json);
if (status && !status.ok) console.warn(status.globalErrors, status.edits);
```

### 9.5 Le client RESTCONF (exécution des requêtes)

Les constructeurs produisent les requêtes ; `createRestconfClient` les
exécute avec un fetch injectable (aucun accès global à l'import), fusionne
les en-têtes (`Accept`/`Content-Type` du requête < en-têtes statiques ou
fournisseur dynamique < en-têtes d'appel) et retourne statut + lecture
d'en-têtes (`Location`, `ETag`, `Last-Modified`) + JSON paresseux
(`undefined` pour un 204). Toute réponse non-2xx lève une
`RestconfRequestError` typée : `status` plus, pour un corps RFC 8040 §7
`ietf-restconf:errors`, les champs `errorType`/`errorTag`/`errorPath` et la
liste `errorMessages` — y compris les conflits d'édition 409/412.

**Authentification (bonnes pratiques)** : le jeton reste dans un état
mémoire de l'application (jamais `localStorage`, jamais une variable
`NEXT_PUBLIC_*`) fourni par le callback `headers` ; les sessions à cookies
passent par `credentials: "include"`.

```ts
import { createRestconfClient, RestconfRequestError } from "yang-browser-engine";

const client = createRestconfClient({
  baseUrl: window.location.origin,
  headers: ({ method, path }) => ({ Authorization: `Bearer ${token}`, "X-Sent-For": `${method} ${path}` }),
  credentials: "include",
  signal: controller.signal,
});

const read = await client.send(createRestconfGetRequest(path));
const etag = read.headers.get("ETag");

try {
  await client.send(createRestconfSetRequest(
    path,
    { module: "acme-router", name: "interface", data: target },
  ), { headers: etag ? { "If-Match": etag } : {} });
} catch (error) {
  if (error instanceof RestconfRequestError) {
    console.error(error.status, error.errorTag, error.errorMessages);
  }
  throw error;
}
```

La navigation paginée (parcourir une grande liste via `depth`), la sonde NMDA
(`createRestconfNmdaProbeRequest`) et les tests correspondants vivent dans
`tests/restconf-client.test.ts`.

Deux filets de sécurité completes : `send(request, { timeoutMs })` coupe la
requête au délai (rejet `TimeoutError`, nouvelles tentatives idempotentes si
`retry` est activé) et `retry: { attempts, backoffMs }` (création du client)
rejoue GET/HEAD uniquement — sur erreur transport, délai dépassé ou 5xx, avec
attente exponentielle — jamais une annulation ni un 4xx, jamais POST/PUT/
PATCH/DELETE. Un `TypeError` navigateur (échec CORS/preflight opaque) devient
une `RestconfNetworkError` : le message porte la liste de contrôle CORS
(`Access-Control-Allow-Origin`, méthodes/en-têtes autorisés, réponse à
`OPTIONS`, URL/réseau) et l'erreur d'origine reste dans `cause`.

### 9.6 Flux de notification (`EventSource`, RFC 8040 §6)

`createRestconfNotificationStream` découvre l'URL du flux dans
`ietf-restconf-monitoring` (préfixe de module optionnel), s'abonne via l'
`EventSource` que l'hôte fournit (ou le global navigateur), livre chaque
message SSE brut à `onNotification` et gère les états `connecting → open`,
`reconnecting` (attente exponentielle plafonnée) et `closed`. `close()` — ou
l'annulation — ferme la source, supprime la reprise en attente et ignore les
messages tardifs ; le décodage du contenu de la notification reste dans
l'application (les payloads comme le XML de notification s'analysent avec le
`DOMParser` de l'hôte).

```ts
import { createRestconfNotificationStream } from "yang-browser-engine";

const stream = createRestconfNotificationStream({
  baseUrl: window.location.origin,   // origine ; la racine vit dans restconfRoot
  restconfRoot: "/restconf",         // défaut, découverte sous cette racine
  encoding: "json",
  onNotification: ({ data }) => console.info("notification", data),
  onStateChange: (state) => void state,
  signal: controller.signal,
  reconnect: { delayMs: 500, maxDelayMs: 30_000 },
});

await stream.ready;        // inscrit ; l'échec de découverte rejette
stream.streamUrl;          // l'URL découverte
stream.close();            // libère l'EventSource ; idempotent
```

Le flux peut porter des paramètres de requête RFC 8040 §4.8 via l'option
`query` : `startTime` et `stopTime` (heures lisibles — elles doivent se
parser, sinon l'appel lève immédiatement) et `filter` (syntaxe propre au
serveur, seul le caractère non vide est vérifié). Les valeurs sont encodées
et jointes à l'URL découverte (avec `&` si elle porte déjà une requête) ;
le serveur décide s'il les honore (RFC 8040 §6.3.1 les autorise, ne les
impose pas).

```ts
const stream = createRestconfNotificationStream({
  baseUrl: window.location.origin,
  restconfRoot: "/restconf",
  encoding: "json",
  query: {
    startTime: "2026-12-01T00:00:00Z",
    stopTime: "2026-12-06T00:00:00Z",
    filter: "ietf-restconf-monitoring:interface-up",
  },
  onNotification: ({ data }) => void data,
});
```

### Authentifier le flux (`withCredentials`, `createFetchEventSource`)

Un `EventSource` navigateur ne peut pas envoyer d'en-tête `Authorization` et n'envoie les cookies qu'avec
`withCredentials`. L'option `withCredentials: true` de `createRestconfNotificationStream` est donc
transmise à la fabrique par défaut — les hôtes fournissant leur propre `createEventSource` contrôlent
l'objet eux-mêmes. Pour les cas qui exigent des en-têtes ou une réprise maîtrisée, `createFetchEventSource`
parle SSE directement sur `fetch` : il réutilise la source d'en-têtes du client (objet statique ou fournisseur
par connexion — même type que `createRestconfClient`), transmet les credentials, analyse les trames SSE
(`data`, `id`, `retry`) et **reprend avec `Last-Event-ID`** à chaque reconnexion, avec le même cadre
d'attente exponentielle plafonnée que le flux. Il pilote sa propre reconnexion ; il n'est pas une fabrique
pour le wrapper (qui gère son propre cycle de vie) mais un consommateur autonome.

```ts
import { createFetchEventSource } from "yang-browser-engine";

const source = createFetchEventSource({
  url: streamUrl,
  headers: { Authorization: "Bearer " + token },   // ou un fournisseur par connexion
  credentials: "include",                          // cookies de session
  signal: controller.signal,
  reconnect: { delayMs: 500, maxDelayMs: 30_000 },
});
source.onopen = () => void 0;
source.onmessage = ({ data, id }) => void [data, id];
source.onerror = () => void 0;
source.close();                                    // idempotent ; les trames tardives sont ignorées
```

### Décoder une notification (`parseRestconfNotification`)

Le flux livre des payloads SSE bruts ; `parseRestconfNotification` décode le
format JSON de RFC 8040 §6.4 : un wrapper `ietf-restconf:notification` (ou le
bare `notification`) contenant `eventTime` et **exactement un** membre de
payload qualifié par module (`<module>:<nom>`). Il accepte le texte `data` brut
ou un objet déjà parsé et renvoie `{ eventTime, notification, data }` — le
payload décodé en valeurs RFC 7951, noms de membres nus. Les formes invalides
lèvent une `RestconfNotificationError` typée (`invalid-json`, `missing-wrapper`,
`missing-event-time`, `invalid-event-time`, `missing-body`, `ambiguous-body`,
`invalid-body-name`, `invalid-body-value`).

Avec l'option `schema` (et un `document` presque vide, requis pour la conversion),
le payload est converti en document XML via l'adaptateur RFC 7951 et validé
contre la notification compilée correspondante — une violation lève
`RestconfNotificationError` avec le code `invalid-body` et les issues moteur
attachées (`error.issues`) ; une notification absente du schéma lève
`unknown-notification`. Sans `schema`, aucun contrôle n'est fait : le décodage
este structurel.

```ts
import { parseRestconfNotification, RestconfNotificationError } from "yang-browser-engine";

const notification = parseRestconfNotification(sseData);
// notification.eventTime, notification.notification, notification.data

try {
  const checked = parseRestconfNotification(sseData, {
    schema,
    document: new DOMParser().parseFromString("<x/>", "text/xml"),
  });
} catch (error) {
  if (error instanceof RestconfNotificationError && error.code === "invalid-body") {
    // error.issues porte les issues moteur : mandatory manquant, type invalide…
  }
}
```

### Découvrir les flux proposés (`discoverSubscribedNotificationStreams`)

`discoverSubscribedNotificationStreams` interroge le magasin opérationnel
`ietf-subscribed-notifications:streams/stream` (RFC 8650 §3.2 — **pas**
`ietf-restconf-monitoring`, dont le support n'est pas requis) et renvoie les
lignes typées des flux que le serveur peut établir : `name` (clé de liste),
`description`, `replaySupport` (vraie si la feuille `replay-support` est
présente et non `false`), `replayLogCreationTime` et `replayLogAgedTime`.
La découverte **ne crée rien** : établir une souscription est un RPC séparé.
Un 404 renvoie une liste vide (le serveur n'offre aucun flux) ; toute autre
réponse non-OK ou un corps illisible lève une erreur. Les lignes sans `name`
chaîne sont ignorées.

```ts
import { discoverSubscribedNotificationStreams } from "yang-browser-engine";

const streams = await discoverSubscribedNotificationStreams({
  baseUrl: window.location.origin,
  restconfRoot: "/restconf",   // défaut
});
// streams : [{ name, description?, replaySupport?, replayLogCreationTime?, replayLogAgedTime? }]
```

Les erreurs RPC de souscription portent aussi l'identité typée de RFC 8650
§3.3 (Table 1) : `RestconfRequestError.subscriptionError` vaut l'une des six
identités — `dscp-unavailable`, `encoding-unsupported`, `filter-unsupported`,
`insufficient-resources`, `no-such-subscription`, `replay-unsupported` — quand
l'`error-app-tag` répond au préfixe `ietf-subscribed-notifications:` et à une
identité de la Table 1 ; `errorAppTag` conserve toujours la valeur brute, même
inconnue. Sans `error-app-tag`, les deux sont `undefined`.

```ts
import { createRestconfClient, RestconfRequestError } from "yang-browser-engine";

try {
  await client.send(establishSubscriptionRequest);
} catch (error) {
  if (error instanceof RestconfRequestError) {
    // error.subscriptionError : identité typée ou undefined
    // error.errorAppTag : valeur brute, toujours conservée
  }
}
```

### Établir une souscription (`establishRestconfSubscription`)

`establishRestconfSubscription` envoie le RPC `establish-subscription` de RFC 8650 / RFC 8639 — POST sur `{root}/operations/ietf-subscribed-notifications:establish-subscription` — et lit l'`id` et le `uri` de la réponse HTTP 200 (jamais un 204 : le corps doit porter les deux). L'entrée est aplatie comme dans l'exemple A.1.1 de RFC 8650 : `stream` (obligatoire), puis au choix `stream-xpath-filter`, `stream-subtree-filter` ou `stream-filter-name` (les trois formes de filtre de RFC 8639 §2.4.2), `replay-start-time`, `stop-time` et `encoding`, tous à l'intérieur de `ietf-subscribed-notifications:input`. La sortie est tolérée nue (`{ id, uri }`) ou enveloppée dans `ietf-subscribed-notifications:output` ; si le serveur a revu le début de relecture, `replay-start-time-revision` est renvoyé en `replayStartTimeRevision`. Un `id` non numérique ou un `uri` manquant lève une erreur ; les erreurs RPC arrivent telles quelles via le client (voir les identités typées ci-dessus).

```ts
import { establishRestconfSubscription } from "yang-browser-engine";

const subscription = await establishRestconfSubscription(client, {
  stream: "NETCONF",
  filter: { kind: "xpath", expression: "/example-module:foo/" },
  replayStartTime: "2026-12-01T00:00:00Z",
  stopTime: "2026-12-07T00:00:00Z",
  encoding: "encode-json",
});
// subscription : { id, uri, replayStartTimeRevision? }
```

### Souscrire à un flux (`createRestconfSubscription`)

`createRestconfSubscription` enchaîne l'établissement (ci-dessus) et le GET unique sur l'URI retournée, à travers la couche SSE partagée (rythme plafonné + analyse des trames, pas le transport) : un seul GET par souscription — un second GET simultané serait rejeté par le serveur en 409. La session perdue — échec de transport, flux rompu ou 404 — signifie une **nouvelle** souscription (une souscription dynamique s'achève avec sa session de transport) : chaque tentative passe par l'ordonnanceur rythmé et passe par `connecting → open → reconnecting → closed`. Un 409 sur le GET ressort en `SubscriptionUriInUseError` (champ `uri`) et n'est **jamais** rejoué ; toute autre réponse non-OK ressort via `onError` sans rejeu ; les échecs d'établissement ressortent via `onError` et rejettent `ready` à la première tentative. `close()` annule le GET et appelle `delete-subscription` avec l'`id` courant ; une réponse `no-such-subscription` compte comme succès (le serveur peut déjà l'avoir supprimée), toute autre erreur de suppression va dans `onError` ; l'annulation du signal hôte déclenche la même fermeture. `ready` résout à la première ouverture, rejette sur un échec de la première tentative, et résout si `close()` arrive avant l'ouverture.

```ts
import { createRestconfSubscription, SubscriptionUriInUseError } from "yang-browser-engine";

const subscription = createRestconfSubscription({
  client,
  stream: "NETCONF",
  filter: { kind: "xpath", expression: "/example-module:foo/" },
  onNotification: ({ data }) => void data,
  onStateChange: (state) => void state,
  onError: (error) => void error,
  signal: controller.signal,
});

await subscription.ready;      // inscrit ; rejette sur échec de la première tentative
subscription.subscriptionId;  // l'id courant, mis à jour après une nouvelle souscription
subscription.uri;             // l'uri courant
subscription.close();         // annule le GET + delete-subscription ; idempotent
```

### Modifier ou supprimer une souscription (`modifyRestconfSubscription`, `deleteRestconfSubscription`)

Deux helpers ferment la boucle des souscriptions dynamiques de RFC 8650 / RFC 8639, tous deux POST sur `{root}/operations/ietf-subscribed-notifications:…` et tous deux résolus sans sortie (les deux RPCs n'ont pas de statement de sortie) :

- `modifyRestconfSubscription(client, { id, filter?, stopTime?, restconfRoot? })` envoie `id` (entier non négatif, sinon erreur) suivi, au choix, du même filtre aplati qu'à l'établissement (`stream-xpath-filter`, `stream-subtree-filter` ou `stream-filter-name`) et de `stop-time`, tous directement dans `ietf-subscribed-notifications:input` — pas d'enveloppe `target`, le RPC ne transporte pas de flux. Un filtre ou une date absents sont laissés inchangés par le serveur ; une erreur RPC ressort telle quelle (la souscription reste inchangée).
- `deleteRestconfSubscription(client, { id, restconfRoot? })` envoie uniquement le `id` obligatoire ; les erreurs ressortent telles quelles — c'est à l'appelant de décider (`close()` avale seulement un `no-such-subscription` idempotent).

```ts
import { modifyRestconfSubscription, deleteRestconfSubscription } from "yang-browser-engine";

await modifyRestconfSubscription(client, {
  id: subscription.subscriptionId,
  stopTime: "2026-12-07T00:00:00Z",
});

await deleteRestconfSubscription(client, { id: subscription.subscriptionId });
```

### Notifications d'état de la souscription

RFC 8639 §2.7 impose que le serveur émette les notifications d'état — `subscription-started`, `subscription-modified`, `subscription-terminated`, `subscription-suspended`, `subscription-resumed`, `subscription-completed` et `replay-completed` — dans des messages SSE séparés. `createRestconfSubscription` les décode et les ressort via le callback `onStateChangeNotification` (champs `type`, `eventTime` et `data`), dérivé du membre de charge module-qualifié ; elles ne passent **jamais** par `onNotification`, qui continue de porter les enregistrements d'événements ordinaires (trames brutes). Une trame illisible n'est ressortie nulle part.

```ts
const subscription = createRestconfSubscription({
  client,
  stream: "NETCONF",
  onStateChangeNotification: ({ type, eventTime, data }) => {
    void type;      // ex. "subscription-modified"
    void eventTime; // horodatage de la trame
    void data;      // charge décodée, noms de membres nus
  },
});
```

## 10. Sécurité des sources non fiables

Le moteur parse du YANG **venu du réseau**. Trois lignes de défense :

1. **Budgets de résolution** (`resolveModuleSet` options `budget`) :
   `maxModules`, `maxSubmodules`, `maxDepth`, `maxSourceCharacters`,
   `deadlineMs` — déborder refuse tout chargement supplémentaire et produit un
   diagnostic (jamais un crash) ;
2. **Budget de compilation** (`compileYangModules` option `budget` →
   `budget: { maxSchemaNodes }`) plafonne la taille du schéma produit ;
3. **Annulation coopérative** partout : `signal` (AbortSignal) sur
   `resolveModuleSet`, `validateDataTree` et `evaluateCandidates`,
   deadlines (`deadlineMs`) sur validation et candidats.

Un snowball de statement (10Mo, imbrication extrême) ne mange donc ni CPU ni
mémoire au-delà des plafonds passés. Les constantes d'aide
`UNTRUSTED_MODULE_BUDGET` / `UNTRUSTED_SCHEMA_NODE_BUDGET` sont internes :
utilisez vos propres valeurs explicites.

## 11. Précompiler pour le navigateur (production)

En production le navigateur devrait charger un **artefact sérialisé** plutôt
que parser des sources YANG à chaque session. La CLI fournie écrit
`yang-schema.json` (schéma sérialisé versionné), `yang-modules/` (textes
source pour le fallback) et `yang-manifest.json` (inventaire nom/révision/
namespace/fichier).

```sh
npx yang-browser-engine precompile yang/*.yang --features acme-router:dual-stack --out dist/schema
```

Codes de sortie : `0` OK, `1` usage ou fichier manquant, `2` diagnostics YANG/
compilation. Sans `--features`, toutes les features restent disponibles.

Côté navigateur, désérialisez l'artefact : `deserializeCompiledSchema`
vérifie l'enveloppe (`format`, `version`, `structure`) lève une
`CompiledSchemaFormatError` avec l'un des codes `format`, `version`,
`structure` ou `unsupported-value` pour qu'une artefact périmé soit un écart
nommé, pas un crash cryptique. `serializeCompiledSchema(schema)` produit le
même format côté serveur/outil (clonage défensif : fonctions, DOM, symboles et
valeurs non finies sont des erreurs, pas des omissions) — parfait pour un
autolog en `localStorage`, cachez le prototypage suivant :

```ts
import { deserializeCompiledSchema, serializeCompiledSchema } from "yang-browser-engine";

const response = await fetch("/schema/yang-schema.json");
const schema = deserializeCompiledSchema(await response.json());
localStorage.setItem("yang-schema", JSON.stringify(serializeCompiledSchema(schema)));
const cached = deserializeCompiledSchema(JSON.parse(localStorage.getItem("yang-schema")!));
```

Pensez à auditer les révisions avec le serveur (§9.2) après chaque rechargement
de l'artefact.

Après chaque build, prouvez que l'export reste sans serveur et dans le budget
avec la CLI : aucun artefact de runtime serveur, aucun code moteur dans le HTML
prerendu ni ses chunks initiaux, exactement le nombre de chunks moteur attendu
(un par routeur qui tire le moteur — `--expected-chunks <n>`, 1 par défaut),
chacun sous le budget brut (260 Kio par défaut, `--budget <octets>`). Le texte
de marqueur peut être surchargé (`--marker <texte>`) et un `basePath` passé
(`--base-path <préfixe>`). Codes de sortie : `0` propre, `1` usage ou répertoire
manquant, `2` constats d'audit.

```sh
npx yang-browser-engine check-export out --expected-chunks 2
```

## 12. Ce que le projet ne fait pas (et où chercher)

- **Pas de couche UI** : ni React hooks ni widgets — `createFormModel`
  produit des données neutres que votre UI consomme (§5) ;
- **Pas de transport** : les constructeurs RESTCONF ne fetchent pas ;
  `readRestconfData` ne décode que du JSON ;
- XPath : moteur compatible XPath 1.0 sur l'arbre accessible — l'intersection
  exacte est listée dans [CONFORMANCE.md](CONFORMANCE.md), interruption
  synchrone impossible dans l'évaluateur tiers (limite documentée, Stage 7b P2) ;
- `deref()` suit les leafrefs et instance-identifiers sur l'arbre accessible ;
  `validateDataTree` vérifie les préfixes XML en portée et compare les noms
  d'étape et de prédicat par namespace et nom local. `require-instance false`
  garde ces contrôles lexicaux tout en ignorant l'existence de la cible.
  Les listes avec clés exigent toutes leurs clés, les listes sans clé une
  position et les leaf-lists une valeur. Une référence de configuration ne
  peut pas viser un nœud d'état. Les références entre racines de premier
  niveau fonctionnent dans une enveloppe datastore. Le schema-mount n'est pas
  pris en charge (voir [CONFORMANCE.md](CONFORMANCE.md)).
  Les annotations de métadonnées (`md:annotation`) ne sont pas évaluées.
  `identityref` et
  `instance-identifier` n'ont pas de forme canonique selon RFC 7950 §§9.10.4
  et 9.13.3 ; `canonicalFormOf` renvoie `undefined` pour ces types ;
- L'exclusivité `case` des `choice` et le développement `uses`/`augment`
  niveau option ne sont pas couverts dans le modèle de formulaire (§5).

Autres ressources : [../README.md](../README.md) (aperçu et statut),
[examples/](../examples/)
(`standalone.html`, `browser-usage.html` : HTML autonome, aucune commande, un
navigateur suffit), [../ROADMAP.md](../ROADMAP.md) (travail ouvert), et
`npx vitest run` pour la suite de tests complète.
