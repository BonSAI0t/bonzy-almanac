// The lines between boxes, drawn into an SVG laid over the tree from where the boxes actually are.
import { hotEdge, type Focus } from "./highlight";

export type Edge = { from: string; to: string; /** Both boxes are in one column: the line loops round the left. */ sameColumn?: boolean; /** Drawn dashed (a tool, not an ingredient). */ dashed?: boolean };

const SVG = "http://www.w3.org/2000/svg";

export function drawEdges(svg: SVGSVGElement, tree: HTMLElement, edges: readonly Edge[], boxOf: (id: string) => Element | null, focus: Focus | null): void {
  svg.replaceChildren();
  const width = tree.scrollWidth;
  const height = tree.scrollHeight;
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const base = tree.getBoundingClientRect();
  const place = (id: string): { left: number; right: number; middle: number } | null => {
    const rect = boxOf(id)?.getBoundingClientRect();
    return rect ? { left: rect.left - base.left, right: rect.right - base.left, middle: (rect.top + rect.bottom) / 2 - base.top } : null;
  };
  for (const edge of edges) {
    const a = place(edge.from);
    const b = place(edge.to);
    if (!a || !b) continue;
    let d: string;
    if (edge.sameColumn) {
      const x = a.left - 2;
      d = `M${x},${a.middle} C${x - 18},${a.middle} ${x - 18},${b.middle} ${b.left - 2},${b.middle}`;
    } else {
      const mid = (a.right + b.left) / 2;
      d = `M${a.right},${a.middle} C${mid},${a.middle} ${mid},${b.middle} ${b.left},${b.middle}`;
    }
    const hot = hotEdge(focus, edge.from, edge.to);
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    path.setAttribute("class", `edge${hot ? " hot" : ""}${focus && !hot ? " cold" : ""}${edge.dashed ? " tool" : ""}`);
    path.dataset["from"] = edge.from;
    path.dataset["to"] = edge.to;
    svg.append(path);
  }
}
