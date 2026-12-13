/**
 * Parent-reference graft jail — `applyGraft` extracted from `validateDataTree`
 * (ROADMAP Stage 10: one extraction per change). RFC 8528 §4: grafted nodes
 * are injected as top-level nodes next to the jail root under a synthetic
 * transport wrapper, for XPath evaluation only — structural validation still
 * walks the jail alone. Mutates `evaluatorOptions` lazily (twin store +
 * virtual root) exactly as the inline closure did.
 */
export function applyGraft(
  accessible: { document: Document },
  graft: Element | undefined,
  evaluatorOptions: {
    instanceIdentifierStore?: Document;
    virtualRoot?: Element;
  },
): {
  accessibleTop: Element;
  instanceIdentifierStore: Document | undefined;
} {
  let accessibleTop: Element = accessible.document.documentElement!;
  let twin: Document | undefined;
  if (graft && graft.children.length > 0) {
    // the graft is injected as top-level nodes next to the jail root under
    // a synthetic transport wrapper (the same pattern as RFC 7950 §5.3),
    // so relative paths reach the grafted nodes through the jail's parent
    // steps while structural validation still only walks the jail. Grafted
    // nodes are never structurally validated.
    twin = accessible.document.implementation.createDocument(null, "", null);
    twin.appendChild(accessible.document.importNode(accessibleTop, true));
    // RFC 8528 §4: the graft is XPath-only — the mounted must/when libraries
    // resolve instance-identifier values (and deref()) against the twin.
    evaluatorOptions.instanceIdentifierStore = twin;
    const wrapper = accessible.document.createElementNS(
      "urn:ietf:params:xml:ns:netconf:base:1.0",
      "data",
    );
    accessible.document.removeChild(accessibleTop);
    wrapper.appendChild(accessibleTop);
    for (const child of Array.from(graft.children)) {
      wrapper.appendChild(accessible.document.importNode(child, true));
    }
    accessible.document.appendChild(wrapper);
    // RFC 8528 §4 (option 1): jail evaluations anchor at the wrapper — absolute
    // paths see jail + graft as top-level nodes; upward steps traverse it.
    evaluatorOptions.virtualRoot = wrapper;
    accessibleTop = wrapper;
  }
  return { accessibleTop, instanceIdentifierStore: twin };
}
