export function workbenchHtml(
  brandMarkUri: string,
  cspSource: string,
  initialTab: "tree" | "tools",
  nonce: string
): string {
  const csp = `default-src 'none'; img-src ${cspSource}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JSON Studio Workbench</title>
  <style>
    body { color: var(--vscode-foreground); background: var(--vscode-editor-background); font: var(--vscode-font-size) var(--vscode-font-family); padding: 0 12px 20px; }
    #brand { display: flex; align-items: center; gap: 8px; height: 32px; margin: 4px 0 8px; color: var(--vscode-descriptionForeground); font-size: 12px; font-weight: 600; letter-spacing: 1px; }
    #brand img { width: 24px; height: 24px; }
    nav { display: flex; gap: 4px; flex-wrap: wrap; border-bottom: 1px solid var(--vscode-panel-border); }
    nav button, #toolbar button, .tool-button, #save-settings { color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: 0; padding: 6px 10px; cursor: pointer; font: inherit; }
    nav button[aria-pressed="true"] { color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
    nav button[aria-pressed="false"] { color: var(--vscode-foreground); background: transparent; }
    button:focus-visible, input:focus-visible, select:focus-visible, [role="treeitem"]:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }
    .view { display: none; padding-top: 10px; }
    .view.active { display: block; }
    #toolbar { display: flex; gap: 8px; margin: 8px 0; flex-wrap: wrap; }
    input, select { box-sizing: border-box; min-width: 0; padding: 6px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border); font: inherit; }
    #filter { flex: 1; }
    #toolbar button:disabled { opacity: .5; cursor: default; }
    .notice, .hint { color: var(--vscode-descriptionForeground); margin: 8px 0; }
    #nodes { overflow: auto; max-height: 72vh; }
    .tree-item { display: flex; min-height: 28px; align-items: center; gap: 7px; padding-top: 3px; padding-bottom: 3px; cursor: pointer; }
    .tree-item:hover { background: var(--vscode-list-hoverBackground); }
    .tree-item[aria-selected="true"] { background: var(--vscode-list-activeSelectionBackground); }
    .tree-label { font-weight: 600; overflow-wrap: anywhere; }
    .tree-summary, .tree-type { color: var(--vscode-descriptionForeground); overflow-wrap: anywhere; }
    .tree-type { font-size: .9em; }
    .toggle { flex: 0 0 20px; width: 20px; padding: 0; border: 0; color: inherit; background: transparent; cursor: pointer; }
    .toggle:disabled { visibility: hidden; }
    .graph-scroll { overflow: auto; max-height: 75vh; border: 1px solid var(--vscode-panel-border); }
    .graph { display: block; }
    .graph-node { cursor: pointer; }
    .graph-node rect { fill: var(--vscode-editorWidget-background); stroke: var(--vscode-widget-border, var(--vscode-panel-border)); }
    .graph-node[aria-pressed="true"] rect { stroke: var(--vscode-focusBorder); stroke-width: 2; }
    .graph-node text { fill: var(--vscode-foreground); font: 12px var(--vscode-font-family); pointer-events: none; }
    .graph-edge { stroke: var(--vscode-descriptionForeground); stroke-width: 1.25; opacity: .75; }
    .tools-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; max-width: 900px; }
    .tool-button { text-align: left; }
    .tool-button:hover, #save-settings:hover, #toolbar button:hover, nav button:hover { filter: brightness(1.1); }
    .settings { max-width: 640px; margin-top: 18px; padding-top: 12px; border-top: 1px solid var(--vscode-panel-border); }
    .setting-row { display: grid; grid-template-columns: minmax(180px, 1fr) minmax(100px, 160px); gap: 12px; align-items: center; margin: 10px 0; }
    .setting-row select { grid-column: 2; }
    #action-status { min-height: 1.4em; color: var(--vscode-descriptionForeground); }
  </style>
</head>
<body data-start-tab="${initialTab}">
  <div id="brand"><img src="${brandMarkUri}" alt=""><span>JSON STUDIO WORKBENCH</span></div>
  <nav aria-label="JSON Studio views">
    <button type="button" data-view="tree" aria-pressed="false">Tree</button>
    <button type="button" data-view="graph" aria-pressed="false">Graph</button>
    <button type="button" data-view="nodeGraph" aria-pressed="false">Node Graph</button>
    <button type="button" data-view="tools" aria-pressed="false">Tools &amp; Settings</button>
  </nav>
  <section id="tree-view" class="view" aria-label="Tree view">
    <div id="toolbar">
      <input id="filter" type="search" placeholder="Filter keys and values" aria-label="Filter JSON nodes">
      <button id="copy-pointer" type="button" disabled>Copy JSON Pointer</button>
      <button id="copy-value" type="button" disabled>Copy Value</button>
    </div>
    <div id="tree-notice" class="notice">Loading JSON...</div>
    <div id="nodes" role="tree" aria-label="JSON nodes"></div>
  </section>
  <section id="graph-view" class="view" aria-label="Graph view">
    <p class="hint">A bounded parent-to-child overview. Select any node to reveal its source in the editor.</p>
    <div id="graph-notice" class="notice"></div>
    <div class="graph-scroll"><svg id="graph" class="graph" role="img" aria-label="JSON graph"></svg></div>
  </section>
  <section id="nodeGraph-view" class="view" aria-label="Node graph view">
    <p id="node-graph-hint" class="hint">Select a node in the tree or graph to inspect its parent and direct children.</p>
    <div id="node-graph-notice" class="notice"></div>
    <div class="graph-scroll"><svg id="node-graph" class="graph" role="img" aria-label="Selected JSON node and its connections"></svg></div>
  </section>
  <section id="tools-view" class="view" aria-label="Commands and settings">
    <h2>Editing commands</h2>
    <div class="tools-grid">
      <button class="tool-button" type="button" data-action="format">Format JSON / JSONC</button>
      <button class="tool-button" type="button" data-action="repair">Repair strict JSON</button>
      <button class="tool-button" type="button" data-action="sort">Sort JSON keys</button>
      <button class="tool-button" type="button" data-action="copyPath">Copy cursor JSON path</button>
      <button class="tool-button" type="button" data-action="escape">Escape selection</button>
      <button class="tool-button" type="button" data-action="unescape">Unescape selection</button>
      <button id="choose-jsonl" class="tool-button" type="button">Choose JSONL / NDJSON file</button>
    </div>
    <p class="hint">Repair and key sorting require strict JSON. Commands run locally through the extension host.</p>
    <p id="action-status" role="status" aria-live="polite"></p>
    <div class="settings">
      <h2>JSON Studio settings</h2>
      <p class="hint">Choose a scope explicitly. New limits apply when the Workbench is reopened.</p>
      <form id="settings-form">
        <label class="setting-row" for="editable-max-mb">
          <span>Transformation and Explorer size limit (MiB)</span>
          <input id="editable-max-mb" type="number" min="1" max="100" step="1" required>
        </label>
        <label class="setting-row" for="explorer-max-nodes">
          <span>Maximum Explorer nodes</span>
          <input id="explorer-max-nodes" type="number" min="100" max="20000" step="1" required>
        </label>
        <label class="setting-row" for="settings-target">
          <span>Save settings to</span>
          <select id="settings-target">
            <option value="user">User settings</option>
            <option value="workspace">Workspace settings</option>
          </select>
        </label>
        <button id="save-settings" type="submit">Save settings</button>
      </form>
    </div>
  </section>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    let nodes = [];
    let truncated = false;
    let selectedNode;
    let activeNodeId;
    let documentStale = false;
    const collapsed = new Set();
    const byId = new Map();
    const childrenById = new Map();
    const filter = document.getElementById("filter");
    const tree = document.getElementById("nodes");
    const treeNotice = document.getElementById("tree-notice");
    const copyPointer = document.getElementById("copy-pointer");
    const copyValue = document.getElementById("copy-value");
    const actionStatus = document.getElementById("action-status");

    function setView(view) {
      document.querySelectorAll("nav [data-view]").forEach((button) => {
        const active = button.dataset.view === view;
        button.setAttribute("aria-pressed", String(active));
      });
      document.querySelectorAll(".view").forEach((section) => {
        section.classList.toggle("active", section.id === view + "-view");
      });
      if (view === "graph") renderGraph();
      if (view === "nodeGraph") renderNodeGraph();
    }

    function selectNode(node) {
      if (documentStale) {
        actionStatus.textContent = "The source changed. Reopen the Workbench to refresh its views.";
        return;
      }
      selectedNode = node;
      activeNodeId = node.id;
      renderTree();
      document.querySelectorAll(".graph-node").forEach((graphNode) => {
        graphNode.setAttribute("aria-pressed", String(Number(graphNode.dataset.nodeId) === node.id));
      });
      copyPointer.disabled = false;
      copyValue.disabled = false;
      vscode.postMessage({ type: "select", offset: node.offset, length: node.length });
      renderNodeGraph();
    }

    function getVisibleNodes() {
      const query = filter.value.trim().toLowerCase();
      const included = new Set();
      if (query) {
        for (const node of nodes) {
          if ((node.label + " " + node.summary + " " + node.pointer + " " + node.type).toLowerCase().includes(query)) {
            let current = node;
            while (current && !included.has(current.id)) {
              included.add(current.id);
              current = current.parentId === null ? undefined : byId.get(current.parentId);
            }
          }
        }
      }
      return nodes.filter((node) => {
        if (query && !included.has(node.id)) return false;
        if (query) return true;
        let parentId = node.parentId;
        while (parentId !== null) {
          if (collapsed.has(parentId)) return false;
          parentId = byId.get(parentId)?.parentId ?? null;
        }
        return true;
      });
    }

    function focusTreeItem(id) {
      const item = Array.from(tree.querySelectorAll('[role="treeitem"]')).find((candidate) =>
        Number(candidate.dataset.nodeId) === id
      );
      if (item) item.focus();
    }

    function renderTree() {
      tree.replaceChildren();
      const visible = getVisibleNodes();
      visible.forEach((node, index) => {
        const row = document.createElement("div");
        const childNodes = childrenById.get(node.id) || [];
        row.className = "tree-item";
        row.dataset.nodeId = String(node.id);
        row.setAttribute("role", "treeitem");
        row.setAttribute("aria-level", String(node.depth + 1));
        row.setAttribute("aria-selected", String(node.id === selectedNode?.id));
        if (childNodes.length) row.setAttribute("aria-expanded", String(!collapsed.has(node.id)));
        row.tabIndex = node.id === activeNodeId || (!activeNodeId && index === 0) ? 0 : -1;
        row.style.paddingLeft = (4 + node.depth * 16) + "px";

        const toggle = document.createElement("button");
        toggle.className = "toggle";
        toggle.type = "button";
        toggle.disabled = childNodes.length === 0;
        toggle.tabIndex = -1;
        toggle.textContent = collapsed.has(node.id) ? "+" : "-";
        toggle.setAttribute("aria-label", (collapsed.has(node.id) ? "Expand " : "Collapse ") + node.label);
        toggle.addEventListener("click", (event) => {
          event.stopPropagation();
          if (collapsed.has(node.id)) collapsed.delete(node.id);
          else collapsed.add(node.id);
          activeNodeId = node.id;
          renderTree();
          focusTreeItem(node.id);
        });

        const label = document.createElement("span");
        label.className = "tree-label";
        label.textContent = node.label;
        const summary = document.createElement("span");
        summary.className = "tree-summary";
        summary.textContent = node.summary;
        const type = document.createElement("span");
        type.className = "tree-type";
        type.textContent = node.type;
        row.title = node.pointer || "(root)";
        row.append(toggle, label, summary, type);
        row.addEventListener("click", () => selectNode(node));
        row.addEventListener("keydown", (event) => {
          const items = Array.from(tree.querySelectorAll('[role="treeitem"]'));
          const currentIndex = items.indexOf(row);
          let nextIndex;
          if (event.key === "ArrowDown") nextIndex = Math.min(currentIndex + 1, items.length - 1);
          else if (event.key === "ArrowUp") nextIndex = Math.max(currentIndex - 1, 0);
          else if (event.key === "Home") nextIndex = 0;
          else if (event.key === "End") nextIndex = items.length - 1;
          else if (event.key === "ArrowRight" && childNodes.length && collapsed.has(node.id)) {
            event.preventDefault();
            collapsed.delete(node.id);
            activeNodeId = node.id;
            renderTree();
            focusTreeItem(node.id);
            return;
          } else if (event.key === "ArrowLeft") {
            event.preventDefault();
            if (childNodes.length && !collapsed.has(node.id)) {
              collapsed.add(node.id);
              activeNodeId = node.id;
              renderTree();
              focusTreeItem(node.id);
            } else if (node.parentId !== null) {
              activeNodeId = node.parentId;
              focusTreeItem(node.parentId);
            }
            return;
          }
          if (nextIndex !== undefined && nextIndex !== currentIndex) {
            event.preventDefault();
            activeNodeId = visible[nextIndex].id;
            items[nextIndex].focus();
            items.forEach((item, itemIndex) => { item.tabIndex = itemIndex === nextIndex ? 0 : -1; });
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            selectNode(node);
          }
        });
        tree.append(row);
      });
      treeNotice.textContent = visible.length + " visible nodes" + (truncated ? " (configured result limit reached)" : "");
    }

    function renderSvg(svg, selected, title, useGraphDepth) {
      svg.replaceChildren();
      const groups = new Map();
      const positions = new Map();
      selected.forEach((node) => {
        const depth = useGraphDepth ? node.graphDepth : node.depth;
        if (!groups.has(depth)) groups.set(depth, []);
        groups.get(depth).push(node);
      });
      let maxDepth = 0;
      for (const [depth, group] of groups) {
        maxDepth = Math.max(maxDepth, depth);
        group.forEach((node, index) => {
          positions.set(node.id, {
            x: 50 + (index % 8) * 205,
            y: 30 + depth * 155 + Math.floor(index / 8) * 90
          });
        });
      }
      const width = 50 + 8 * 205;
      const height = Math.max(220, 100 + maxDepth * 155 + Math.ceil(selected.length / 8) * 90);
      svg.setAttribute("viewBox", "0 0 " + width + " " + height);
      svg.style.width = width + "px";
      svg.style.height = height + "px";
      svg.setAttribute("aria-label", title);
      const edgeLayer = document.createElementNS("http://www.w3.org/2000/svg", "g");
      selected.forEach((node) => {
        const parentPosition = positions.get(node.parentId);
        const childPosition = positions.get(node.id);
        if (!parentPosition || !childPosition) return;
        const edge = document.createElementNS("http://www.w3.org/2000/svg", "line");
        edge.setAttribute("x1", String(parentPosition.x + 82));
        edge.setAttribute("y1", String(parentPosition.y + 48));
        edge.setAttribute("x2", String(childPosition.x + 82));
        edge.setAttribute("y2", String(childPosition.y));
        edge.setAttribute("class", "graph-edge");
        edgeLayer.append(edge);
      });
      svg.append(edgeLayer);
      selected.forEach((node) => {
        const position = positions.get(node.id);
        const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
        group.setAttribute("class", "graph-node");
        group.setAttribute("role", "button");
        group.setAttribute("tabindex", "0");
        group.dataset.nodeId = String(node.id);
        group.setAttribute("aria-label", node.label + ", " + node.type + ", " + (node.pointer || "root"));
        group.setAttribute("aria-pressed", String(node.id === selectedNode?.id));
        group.addEventListener("click", () => selectNode(byId.get(node.id) || node));
        group.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            selectNode(byId.get(node.id) || node);
          }
        });
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", String(position.x));
        rect.setAttribute("y", String(position.y));
        rect.setAttribute("width", "164");
        rect.setAttribute("height", "48");
        rect.setAttribute("rx", "5");
        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", String(position.x + 8));
        text.setAttribute("y", String(position.y + 20));
        text.textContent = node.label.length > 20 ? node.label.slice(0, 17) + "..." : node.label;
        const type = document.createElementNS("http://www.w3.org/2000/svg", "text");
        type.setAttribute("x", String(position.x + 8));
        type.setAttribute("y", String(position.y + 38));
        type.setAttribute("opacity", ".75");
        type.textContent = node.type;
        group.append(rect, text, type);
        const titleNode = document.createElementNS("http://www.w3.org/2000/svg", "title");
        titleNode.textContent = (node.pointer || "root") + " - " + node.summary;
        group.append(titleNode);
        svg.append(group);
      });
    }

    function renderGraph() {
      const selected = nodes.filter((node) => node.depth <= 14).slice(0, 260);
      const limited = selected.length < nodes.length;
      document.getElementById("graph-notice").textContent =
        selected.length + " nodes rendered" + (limited ? " (limited to 260 nodes and 14 levels)" : "");
      renderSvg(document.getElementById("graph"), selected, "JSON parent-child graph", false);
    }

    function renderNodeGraph() {
      const focus = selectedNode || nodes[0];
      const svg = document.getElementById("node-graph");
      if (!focus) {
        svg.replaceChildren();
        document.getElementById("node-graph-notice").textContent = "No JSON nodes are available.";
        return;
      }
      const parent = focus.parentId === null ? undefined : byId.get(focus.parentId);
      const children = (childrenById.get(focus.id) || []).slice(0, 32);
      const related = [];
      if (parent) related.push(Object.assign({}, parent, { graphDepth: 0 }));
      related.push(Object.assign({}, focus, { graphDepth: parent ? 1 : 0 }));
      children.forEach((node) => related.push(Object.assign({}, node, { graphDepth: parent ? 2 : 1 })));
      document.getElementById("node-graph-notice").textContent =
        "Showing " + related.length + " connected nodes around " + focus.label +
        (children.length < (childrenById.get(focus.id) || []).length ? " (children limited to 32)" : "");
      renderSvg(svg, related, "Connections around " + focus.label, true);
    }

    document.querySelectorAll("nav [data-view]").forEach((button) => {
      button.addEventListener("click", () => setView(button.dataset.view));
    });
    filter.addEventListener("input", () => {
      activeNodeId = undefined;
      renderTree();
    });
    copyPointer.addEventListener("click", () => {
      if (selectedNode) vscode.postMessage({ type: "copyPointer", nodeId: selectedNode.id });
    });
    copyValue.addEventListener("click", () => {
      if (selectedNode) vscode.postMessage({ type: "copyValue", nodeId: selectedNode.id });
    });
    document.querySelectorAll("[data-action]").forEach((button) => {
      button.addEventListener("click", () => {
        actionStatus.textContent = "Running " + button.textContent + "…";
        vscode.postMessage({ type: "runCommand", action: button.dataset.action });
      });
    });
    document.getElementById("choose-jsonl").addEventListener("click", () => {
      vscode.postMessage({ type: "chooseJsonl" });
    });
    document.getElementById("settings-form").addEventListener("submit", (event) => {
      event.preventDefault();
      vscode.postMessage({
        type: "saveSettings",
        editableMaxMB: Number(document.getElementById("editable-max-mb").value),
        explorerMaxNodes: Number(document.getElementById("explorer-max-nodes").value),
        target: document.getElementById("settings-target").value
      });
    });
    window.addEventListener("message", (event) => {
      const message = event.data;
      if (message.type === "stale") {
        documentStale = true;
        copyPointer.disabled = true;
        copyValue.disabled = true;
        actionStatus.textContent = "The source changed. Reopen the Workbench to refresh its views.";
      } else if (message.type === "data" && Array.isArray(message.nodes)) {
        nodes = message.nodes;
        truncated = Boolean(message.truncated);
        byId.clear();
        childrenById.clear();
        nodes.forEach((node) => {
          byId.set(node.id, node);
          if (node.parentId !== null) {
            if (!childrenById.has(node.parentId)) childrenById.set(node.parentId, []);
            childrenById.get(node.parentId).push(node);
          }
        });
        if (message.settings) {
          document.getElementById("editable-max-mb").value = String(message.settings.editableMaxMB);
          document.getElementById("explorer-max-nodes").value = String(message.settings.explorerMaxNodes);
        }
        renderTree();
        renderGraph();
        renderNodeGraph();
        setView(document.body.dataset.startTab || "tree");
      } else if (message.type === "settingsSaved") {
        actionStatus.textContent = message.message;
      } else if (message.type === "actionComplete") {
        actionStatus.textContent = message.message;
      } else if (message.type === "settingsError" || message.type === "actionError") {
        actionStatus.textContent = "Error: " + message.message;
      }
    });
    vscode.postMessage({ type: "ready" });
  </script>
</body>
</html>`;
}
