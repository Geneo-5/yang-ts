// House style: no single-line control-flow bodies.
//
// `if (x) return y;`, `for (...) f();`, `while (x) g();` and friends are banned —
// a control-flow construct must break after its keyword. Prettier expands block
// bodies but happily collapses bare-body constructs onto one line, so this rule
// is the explicit, named ban (curly:all prevents bare bodies; this rule names
// the actual house rule and fires even on block-bodied one-liners).
//
// Allowed shapes:
//   if (x) {
//     return y;
//   }
//   if (x)
//     return y;   // break after the keyword, bare body on its own line
//
// Banned shapes:
//   if (x) return y;        // bare body on the header line
//   if (x) { return y; }    // block body on one line
//   for (const i of xs) f(i);
//   try { a(); } catch (e) { b(); }

export default {
  meta: {
    type: "problem",
    docs: {
      description:
        "Break after the control-flow keyword — no single-line control-flow bodies",
    },
    schema: [],
    messages: {
      singleLine:
        "Break after the control-flow keyword — no single-line bodies",
    },
  },
  create(context) {
    const report = (node) => {
      context.report({ node, messageId: "singleLine" });
    };
    const bareBodyOnHeaderLine = (node, body) => {
      if (
        body &&
        body.type !== "BlockStatement" &&
        body.loc.start.line === node.loc.start.line
      ) {
        report(node);
      }
    };
    return {
      IfStatement(node) {
        if (node.loc.start.line === node.loc.end.line) return report(node);
        bareBodyOnHeaderLine(node, node.consequent);
        bareBodyOnHeaderLine(node, node.alternate);
      },
      ForStatement(node) {
        if (node.loc.start.line === node.loc.end.line) return report(node);
        bareBodyOnHeaderLine(node, node.body);
      },
      ForInStatement(node) {
        if (node.loc.start.line === node.loc.end.line) return report(node);
        bareBodyOnHeaderLine(node, node.body);
      },
      ForOfStatement(node) {
        if (node.loc.start.line === node.loc.end.line) return report(node);
        bareBodyOnHeaderLine(node, node.body);
      },
      WhileStatement(node) {
        if (node.loc.start.line === node.loc.end.line) return report(node);
        bareBodyOnHeaderLine(node, node.body);
      },
      DoWhileStatement(node) {
        if (node.loc.start.line === node.loc.end.line) return report(node);
        bareBodyOnHeaderLine(node, node.body);
      },
      CatchClause(node) {
        if (node.loc.start.line === node.loc.end.line) report(node);
      },
    };
  },
};
