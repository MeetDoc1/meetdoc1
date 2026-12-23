"""Generate a clean, planar, light-green & white Control Flow Graph (JPG)
for backend/disease_specialties.py :: get_specialty_for_disease().

Follows CSE 327 Lecture 12 (Unit Testing) notation rules:
- 12 nodes (max 20)
- 16 internal directed edges
- 5 predicate nodes (nodes 1, 4, 7, 8, 9) -> compound `or` split into 2 nodes
- 1 external entry arc (into node 1), 1 external exit arc (out of node 12)
- Every node has >= 1 incoming arc and >= 1 outgoing arc
- Logical Exit Node (node 12) provides single-exit closure
- Zero crossing edges (100% planar) -> 6 regions clearly visible (R1..R6)
- Cyclomatic Complexity = R = P + 1 = E - N + 2 = 6
"""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.patches as mpatches
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch, Circle
from PIL import Image


OUTPUT_JPG = Path(__file__).resolve().parent.parent / "backend" / "tests" / "whitebox_cfg.jpg"
TEMP_PNG = Path(__file__).resolve().parent / "whitebox_cfg_tmp.png"

# Light Green & White Palette
WHITE = "#FFFFFF"
BG_SOFT_GREEN = "#F2FBF4"       # CFG inner canvas
PANEL_GREEN = "#F7FCF8"         # Code card background
NODE_SEQ_FILL = "#DFF5E3"       # Sequential node fill
NODE_PRED_FILL = "#B6E8C1"      # Predicate node fill (slightly deeper mint)
NODE_BORDER = "#2E7D32"         # Classic forest green
NODE_PRED_BORDER = "#1B5E20"    # Deeper green for predicate rings
TEXT_DARK = "#103216"           # Deep green-black for crisp legibility
TEXT_MUTED = "#3F6946"          # Soft dark green for subtitles/labels
EDGE_COLOR = "#1E5C28"          # Arrow color
REGION_BG = "#E6F6E9"           # Subtle region badge fill
REGION_BORDER = "#7FB989"       # Soft sage border
REGION_TEXT = "#2B6A36"         # Region badge label
BADGE_T_BG = "#E8F8EB"
BADGE_F_BG = "#FFFFFF"
DIVIDER_GREEN = "#A5D6AE"


def draw_curved_arrow(ax, pts, color=EDGE_COLOR, lw=1.9, rad=0.0, arrowstyle="-|>", mutation_scale=15):
    """Draw a clean smooth polyline or curved arrow."""
    if len(pts) == 2:
        arrow = FancyArrowPatch(
            pts[0],
            pts[1],
            arrowstyle=arrowstyle,
            mutation_scale=mutation_scale,
            linewidth=lw,
            color=color,
            connectionstyle=f"arc3,rad={rad}",
            shrinkA=0,
            shrinkB=0,
            zorder=2,
        )
        ax.add_patch(arrow)
    else:
        # Draw smooth segments with rounded corners using Bezier-like Path or straight segments + head
        xs = [p[0] for p in pts[:-1]]
        ys = [p[1] for p in pts[:-1]]
        ax.plot(xs, ys, color=color, linewidth=lw, solid_capstyle="round", solid_joinstyle="round", zorder=2)
        arrow = FancyArrowPatch(
            pts[-2],
            pts[-1],
            arrowstyle=arrowstyle,
            mutation_scale=mutation_scale,
            linewidth=lw,
            color=color,
            shrinkA=0,
            shrinkB=0,
            zorder=2,
        )
        ax.add_patch(arrow)


def draw_rounded_path_arrow(ax, pts, radius=0.35, color=EDGE_COLOR, lw=1.9, mutation_scale=15):
    """Draw an orthogonal/multi-segment path with smoothly rounded corners ending in an arrowhead."""
    import numpy as np
    from matplotlib.path import Path as MPath

    verts = []
    codes = []
    verts.append(pts[0])
    codes.append(MPath.MOVETO)

    for i in range(1, len(pts) - 1):
        p_prev = np.array(pts[i - 1], dtype=float)
        p_curr = np.array(pts[i], dtype=float)
        p_next = np.array(pts[i + 1], dtype=float)

        v1 = p_prev - p_curr
        v2 = p_next - p_curr
        l1 = np.linalg.norm(v1)
        l2 = np.linalg.norm(v2)
        r = min(radius, l1 * 0.45, l2 * 0.45)

        start = p_curr + (v1 / l1) * r
        end = p_curr + (v2 / l2) * r

        verts.append(tuple(start))
        codes.append(MPath.LINETO)
        verts.append(tuple(p_curr))
        codes.append(MPath.CURVE3)
        verts.append(tuple(end))
        codes.append(MPath.CURVE3)

    # Stop slightly before last point so arrowhead sits flush
    p_before = np.array(pts[-2], dtype=float)
    p_last = np.array(pts[-1], dtype=float)
    d = p_last - p_before
    dl = np.linalg.norm(d)
    head_len = 0.24
    stem_end = p_last - (d / dl) * head_len if dl > head_len else p_before

    verts.append(tuple(stem_end))
    codes.append(MPath.LINETO)

    patch = mpatches.PathPatch(
        MPath(verts, codes),
        facecolor="none",
        edgecolor=color,
        linewidth=lw,
        capstyle="round",
        joinstyle="round",
        zorder=2,
    )
    ax.add_patch(patch)

    head = FancyArrowPatch(
        tuple(p_last - (d / dl) * (head_len + 0.05)),
        tuple(p_last),
        arrowstyle="-|>",
        mutation_scale=mutation_scale,
        linewidth=lw,
        color=color,
        shrinkA=0,
        shrinkB=0,
        zorder=2.1,
    )
    ax.add_patch(head)


def add_edge_label(ax, x, y, text):
    is_true = text == "T"
    bg = BADGE_T_BG if is_true else BADGE_F_BG
    border = NODE_PRED_BORDER if is_true else REGION_BORDER
    tcolor = NODE_PRED_BORDER if is_true else TEXT_MUTED
    ax.text(
        x,
        y,
        text,
        fontsize=9.5,
        fontweight="bold",
        color=tcolor,
        ha="center",
        va="center",
        bbox=dict(boxstyle="round,pad=0.22,rounding_size=0.25", facecolor=bg, edgecolor=border, linewidth=1.0),
        zorder=5,
    )


def add_region_badge(ax, x, y, text):
    ax.text(
        x,
        y,
        text,
        fontsize=8.8,
        fontweight="bold",
        color=REGION_TEXT,
        ha="center",
        va="center",
        bbox=dict(
            boxstyle="round,pad=0.26,rounding_size=0.35",
            facecolor=REGION_BG,
            edgecolor=REGION_BORDER,
            linewidth=1.0,
            linestyle="--",
        ),
        zorder=1.5,
    )


def build_cfg_image():
    fig = plt.figure(figsize=(13.6, 9.6), facecolor=WHITE, dpi=200)

    # Full-figure white canvas axis for header & footer
    bg_ax = fig.add_axes([0, 0, 1, 1], facecolor=WHITE)
    bg_ax.set_xlim(0, 100)
    bg_ax.set_ylim(0, 100)
    bg_ax.axis("off")

    # Outer subtle green accent border bar at top
    bg_ax.add_patch(mpatches.Rectangle((0, 99.1), 100, 0.9, facecolor=NODE_BORDER, edgecolor="none"))

    # Title & Subtitle
    bg_ax.text(
        3.2,
        94.8,
        "Control Flow Graph (CFG) — White-Box Basis Path Testing",
        fontsize=20,
        fontweight="bold",
        color=NODE_PRED_BORDER,
        va="center",
    )
    bg_ax.text(
        3.2,
        91.0,
        "MeetDoc Backend  •  backend/disease_specialties.py :: get_specialty_for_disease()  •  CSE 327 Lecture 12 Rules",
        fontsize=10.8,
        color=TEXT_MUTED,
        va="center",
    )
    # Right-side CC pill in header
    bg_ax.add_patch(
        FancyBboxPatch(
            (77.5, 90.2),
            19.3,
            6.6,
            boxstyle="round,pad=0.2,rounding_size=0.8",
            facecolor=NODE_SEQ_FILL,
            edgecolor=NODE_BORDER,
            linewidth=1.5,
        )
    )
    bg_ax.text(87.15, 94.5, "Cyclomatic Complexity", fontsize=9.0, fontweight="bold", color=TEXT_MUTED, ha="center", va="center")
    bg_ax.text(87.15, 91.9, "CC = 6", fontsize=14.5, fontweight="bold", color=NODE_PRED_BORDER, ha="center", va="center")

    # Header rule
    bg_ax.plot([3.2, 96.8], [88.2, 88.2], color=DIVIDER_GREEN, linewidth=1.6)

    # ------------------------------------------------------------------
    # LEFT PANEL: Annotated Source Code + Formulas + Legend
    # ------------------------------------------------------------------
    left_box = FancyBboxPatch(
        (3.2, 29.0),
        38.5,
        56.5,
        boxstyle="round,pad=0.15,rounding_size=1.0",
        facecolor=PANEL_GREEN,
        edgecolor=DIVIDER_GREEN,
        linewidth=1.4,
    )
    bg_ax.add_patch(left_box)

    bg_ax.text(
        5.0,
        82.6,
        "Source Code → Node Mapping",
        fontsize=12.0,
        fontweight="bold",
        color=NODE_PRED_BORDER,
        va="center",
    )
    bg_ax.plot([5.0, 39.9], [80.3, 80.3], color=DIVIDER_GREEN, linewidth=1.0)

    # Code lines: (y, badge_list, code_text, is_pred)
    code_rows = [
        (77.0, [], "def get_specialty_for_disease(disease_name):", False),
        (72.6, ["1"], "    if not disease_name:", True),
        (68.2, ["2"], '        return SPECIALTIES["GENERAL_MEDICINE"]', False),
        (63.4, ["3"], "    clean_name = disease_name.strip()", False),
        (58.6, ["4"], "    if clean_name in DISEASE_TO_SPECIALTY:", True),
        (54.2, ["5"], "        return DISEASE_TO_SPECIALTY[clean_name]", False),
        (49.4, ["6"], "    clean_lower = clean_name.lower()", False),
        (44.6, ["7"], "    for known_disease, specialty in", True),
        (41.6, [], "            DISEASE_TO_SPECIALTY.items():", False),
        (37.4, ["8", "9"], "        if known.lower() in clean_lower", True),
        (34.4, [], "                or clean_lower in known.lower():", False),
        (30.9, ["10"], "            return specialty", False),
    ]

    # Put return fallback & logical exit nicely by spacing cleanly inside left box
    # Re-layout code rows cleanly with generous spacing
    bg_ax.text(4.8, 78.0, "", fontsize=1)  # no-op anchor

    # Actually clear and re-draw left panel rows with exact y positions
    code_rows = [
        (77.4, [], "def get_specialty_for_disease(disease_name):", False, False),
        (73.3, [("1", True)], "  if not disease_name:", True, False),
        (69.2, [("2", False)], '      return SPECIALTIES["GENERAL_MEDICINE"]', False, False),
        (64.8, [("3", False)], "  clean_name = disease_name.strip()", False, False),
        (60.4, [("4", True)], "  if clean_name in DISEASE_TO_SPECIALTY:", True, False),
        (56.3, [("5", False)], "      return DISEASE_TO_SPECIALTY[clean_name]", False, False),
        (51.9, [("6", False)], "  clean_lower = clean_name.lower()", False, False),
        (47.5, [("7", True)], "  for known_disease, specialty in", True, False),
        (44.7, [], "          DISEASE_TO_SPECIALTY.items():", False, False),
        (40.3, [("8", True)], "      if known_disease.lower() in clean_lower", True, False),
        (36.4, [("9", True)], "         or clean_lower in known_disease.lower():", True, False),
        (32.3, [("10", False)], "          return specialty", False, False),
        (28.0, [("11", False)], '  return SPECIALTIES["GENERAL_MEDICINE"]', False, False),
        (23.8, [("12", "exit")], "  # Logical Exit Node (single-exit closure)", False, True),
    ]

    # Adjust left box height to comfortably hold row 12
    left_box.set_y(21.2)
    left_box.set_height(64.3)

    # Clear the unused first loop text — draw only this clean set
    for y, badges, code, is_pred, is_exit in code_rows:
        if badges:
            btxt, bkind = badges[0]
            if bkind == "exit":
                fc, ec, ls = WHITE, NODE_BORDER, "--"
            elif bkind is True:
                fc, ec, ls = NODE_PRED_FILL, NODE_PRED_BORDER, "-"
            else:
                fc, ec, ls = NODE_SEQ_FILL, NODE_BORDER, "-"
            circ = mpatches.Ellipse(
                (6.0, y),
                width=2.55,
                height=3.05,
                facecolor=fc,
                edgecolor=ec,
                linewidth=1.35,
                linestyle=ls,
                zorder=4,
            )
            bg_ax.add_patch(circ)
            bg_ax.text(6.0, y, btxt, fontsize=8.3, fontweight="bold", color=TEXT_DARK, ha="center", va="center", zorder=5)
        bg_ax.text(
            7.9,
            y,
            code,
            fontsize=8.25,
            fontfamily="DejaVu Sans Mono",
            fontweight="bold" if is_pred else "normal",
            color=TEXT_MUTED if is_exit else TEXT_DARK,
            va="center",
            zorder=4,
        )

    # Bottom-left card: Complexity Calculations + Legend
    metrics_box = FancyBboxPatch(
        (3.2, 4.0),
        38.5,
        15.2,
        boxstyle="round,pad=0.15,rounding_size=1.0",
        facecolor=WHITE,
        edgecolor=NODE_BORDER,
        linewidth=1.35,
    )
    bg_ax.add_patch(metrics_box)

    bg_ax.text(5.0, 16.9, "Cyclomatic Complexity Check (3 Methods)", fontsize=10.3, fontweight="bold", color=NODE_PRED_BORDER, va="center")
    bg_ax.plot([5.0, 39.9], [15.1, 15.1], color=DIVIDER_GREEN, linewidth=0.9)

    bg_ax.text(5.2, 12.7, "1.  Regions (R1–R6, incl. outer):", fontsize=8.9, color=TEXT_DARK, va="center")
    bg_ax.text(39.4, 12.7, "R = 6", fontsize=9.4, fontweight="bold", color=NODE_PRED_BORDER, ha="right", va="center")
    bg_ax.text(5.2, 10.0, "2.  Predicates + 1 (Nodes 1, 4, 7, 8, 9):", fontsize=8.9, color=TEXT_DARK, va="center")
    bg_ax.text(39.4, 10.0, "5 + 1 = 6", fontsize=9.4, fontweight="bold", color=NODE_PRED_BORDER, ha="right", va="center")
    bg_ax.text(5.2, 7.3, "3.  Edges − Nodes + 2 (E=16, N=12):", fontsize=8.9, color=TEXT_DARK, va="center")
    bg_ax.text(39.4, 7.3, "16 − 12 + 2 = 6", fontsize=9.4, fontweight="bold", color=NODE_PRED_BORDER, ha="right", va="center")

    # ------------------------------------------------------------------
    # RIGHT PANEL: Planar Control Flow Graph
    # ------------------------------------------------------------------
    cfg_ax = fig.add_axes([0.440, 0.118, 0.528, 0.737], facecolor=BG_SOFT_GREEN)
    cfg_ax.set_xlim(-3.3, 6.2)
    cfg_ax.set_ylim(-11.4, 1.35)
    cfg_ax.set_aspect("equal", adjustable="datalim")
    cfg_ax.set_xticks([])
    cfg_ax.set_yticks([])
    for spine in cfg_ax.spines.values():
        spine.set_edgecolor(NODE_BORDER)
        spine.set_linewidth(1.8)

    # Corner "CFG" label (Slide style)
    cfg_ax.text(
        5.9,
        -11.05,
        "CFG",
        fontsize=12.5,
        fontweight="bold",
        color=NODE_PRED_BORDER,
        ha="right",
        va="bottom",
    )

    # Node coordinates (100% planar layout — zero edge crossings!)
    pos = {
        1: (0.2, 0.0),
        2: (-2.2, -1.6),
        3: (1.4, -1.6),
        4: (1.4, -3.2),
        5: (-0.8, -4.8),
        6: (2.6, -4.8),
        7: (2.6, -6.3),
        8: (2.6, -7.8),
        9: (4.45, -7.8),
        10: (2.6, -9.4),
        11: (0.85, -7.8),
        12: (0.85, -10.35),
    }

    r = 0.44  # node radius

    # Outer & inner region badges (placed in open whitespace of each enclosed area!)
    add_region_badge(cfg_ax, -0.45, -5.85, "R1")   # Inside 1-2-12-5-4-3-1
    add_region_badge(cfg_ax, 0.78, -6.0, "R2")     # WAIT: check exact region coordinates below!

    # Remove placeholder R1/R2 by just replacing cleanly before draw (we'll assign exact coords below)
    for txt in list(cfg_ax.texts):
        if txt.get_text() in ("R1", "R2"):
            txt.remove()

    # Exact region interior points verified geometrically:
    # R1: bounded by 1->2->12 (x=-2.2) on left, 1->3->4->5->12 (x=-0.8) on right
    add_region_badge(cfg_ax, -1.50, -5.6, "R1")
    # R2: bounded by 4->5->12 (x=-0.8) on left, 4->6->7->11->12 (x=0.85..2.6) on right
    add_region_badge(cfg_ax, 0.05, -6.8, "R2")
    # R3: bounded by 7->11->12 (x=0.85) on left, 7->8->10->12 (x=2.6) on right
    add_region_badge(cfg_ax, 1.72, -8.3, "R3")
    # R4: triangle bounded by 8->9 (top), 9->10 (right-diag), 8->10 (left vertical)
    add_region_badge(cfg_ax, 3.22, -8.42, "R4")
    # R5: loop region bounded by 7->8 (left), 8->9 (bottom), 9->7 loop-back arc (right/top)
    add_region_badge(cfg_ax, 4.10, -6.55, "R5")
    # R6: outermost unbounded region
    add_region_badge(cfg_ax, -2.15, 0.55, "R6 (outer)")

    # Helper points on circle boundaries
    def top(n):
        return (pos[n][0], pos[n][1] + r)

    def bot(n):
        return (pos[n][0], pos[n][1] - r)

    def left(n):
        return (pos[n][0] - r, pos[n][1])

    def right(n):
        return (pos[n][0] + r, pos[n][1])

    import math

    def edge_pt(n, target_xy):
        x0, y0 = pos[n]
        dx = target_xy[0] - x0
        dy = target_xy[1] - y0
        d = math.hypot(dx, dy)
        return (x0 + dx / d * r, y0 + dy / d * r)

    # --- 1 External Entry Arc (into Node 1) ---
    draw_curved_arrow(cfg_ax, [(0.2, 1.15), top(1)])
    cfg_ax.text(0.45, 0.90, "Entry", fontsize=8.8, fontweight="bold", color=NODE_PRED_BORDER, va="center", ha="left")

    # --- 16 Internal Directed Edges ---
    # 1 -> 2 (T)
    draw_rounded_path_arrow(cfg_ax, [left(1), (-2.2, 0.0), top(2)], radius=0.45)
    add_edge_label(cfg_ax, -1.25, 0.0, "T")

    # 1 -> 3 (F)
    draw_rounded_path_arrow(cfg_ax, [right(1), (1.4, 0.0), top(3)], radius=0.42)
    add_edge_label(cfg_ax, 1.05, 0.0, "F")

    # 2 -> 12 (straight down far left, curve into left of 12)
    draw_rounded_path_arrow(cfg_ax, [bot(2), (-2.2, -10.35), left(12)], radius=0.55)

    # 3 -> 4
    draw_curved_arrow(cfg_ax, [bot(3), top(4)])

    # 4 -> 5 (T)
    draw_rounded_path_arrow(cfg_ax, [left(4), (-0.8, -3.2), top(5)], radius=0.42)
    add_edge_label(cfg_ax, 0.05, -3.2, "T")

    # 4 -> 6 (F)
    draw_rounded_path_arrow(cfg_ax, [right(4), (2.6, -3.2), top(6)], radius=0.40)
    add_edge_label(cfg_ax, 2.25, -3.2, "F")

    # 5 -> 12 (down inner-left channel, curve into upper-left of 12)
    draw_rounded_path_arrow(
        cfg_ax,
        [bot(5), (-0.8, -9.55), (0.54, -9.55), edge_pt(12, (0.54, -9.55))],
        radius=0.35,
    )

    # 6 -> 7
    draw_curved_arrow(cfg_ax, [bot(6), top(7)])

    # 7 -> 11 (F)
    draw_rounded_path_arrow(cfg_ax, [left(7), (0.85, -6.3), top(11)], radius=0.40)
    add_edge_label(cfg_ax, 1.48, -6.3, "F")

    # 11 -> 12
    draw_curved_arrow(cfg_ax, [bot(11), top(12)])

    # 7 -> 8 (T)
    draw_curved_arrow(cfg_ax, [bot(7), top(8)])
    add_edge_label(cfg_ax, 2.6, -7.02, "T")

    # 8 -> 10 (T)
    draw_curved_arrow(cfg_ax, [bot(8), top(10)])
    add_edge_label(cfg_ax, 2.6, -8.58, "T")

    # 8 -> 9 (F)
    draw_curved_arrow(cfg_ax, [right(8), left(9)])
    add_edge_label(cfg_ax, 3.53, -7.8, "F")

    # 9 -> 10 (T)
    draw_rounded_path_arrow(cfg_ax, [bot(9), (4.45, -9.4), right(10)], radius=0.38)
    add_edge_label(cfg_ax, 3.92, -9.4, "T")

    # 9 -> 7 (F — loop back along right side!)
    draw_rounded_path_arrow(cfg_ax, [right(9), (5.5, -7.8), (5.5, -6.3), right(7)], radius=0.42)
    add_edge_label(cfg_ax, 5.5, -7.05, "F")

    # 10 -> 12
    draw_rounded_path_arrow(cfg_ax, [bot(10), (2.6, -10.35), right(12)], radius=0.38)

    # --- 1 External Exit Arc (out of Node 12) ---
    draw_curved_arrow(cfg_ax, [bot(12), (0.85, -11.30)])
    cfg_ax.text(1.08, -11.12, "Exit", fontsize=8.8, fontweight="bold", color=NODE_PRED_BORDER, va="center", ha="left")

    # --- Draw Nodes on top ---
    predicates = {1, 4, 7, 8, 9}
    for n, (x, y) in pos.items():
        if n == 12:
            fc, ec, lw, ls = WHITE, NODE_BORDER, 2.1, "--"
        elif n in predicates:
            fc, ec, lw, ls = NODE_PRED_FILL, NODE_PRED_BORDER, 2.2, "-"
        else:
            fc, ec, lw, ls = NODE_SEQ_FILL, NODE_BORDER, 1.8, "-"

        circle = Circle((x, y), radius=r, facecolor=fc, edgecolor=ec, linewidth=lw, linestyle=ls, zorder=4)
        cfg_ax.add_patch(circle)
        cfg_ax.text(
            x,
            y,
            str(n),
            fontsize=12.5,
            fontweight="bold",
            color=TEXT_DARK,
            ha="center",
            va="center",
            zorder=5,
        )

    # ------------------------------------------------------------------
    # BOTTOM RIGHT LEGEND BAR (under CFG)
    # ------------------------------------------------------------------
    leg_box = FancyBboxPatch(
        (44.0, 4.0),
        52.8,
        5.5,
        boxstyle="round,pad=0.15,rounding_size=0.8",
        facecolor=PANEL_GREEN,
        edgecolor=DIVIDER_GREEN,
        linewidth=1.2,
    )
    bg_ax.add_patch(leg_box)

    # Legend item 1: Sequential node
    bg_ax.add_patch(mpatches.Ellipse((46.4, 6.75), 2.1, 2.5, facecolor=NODE_SEQ_FILL, edgecolor=NODE_BORDER, linewidth=1.4))
    bg_ax.text(48.1, 6.75, "Sequential Node", fontsize=8.8, color=TEXT_DARK, va="center")

    # Legend item 2: Predicate node
    bg_ax.add_patch(mpatches.Ellipse((60.8, 6.75), 2.1, 2.5, facecolor=NODE_PRED_FILL, edgecolor=NODE_PRED_BORDER, linewidth=1.8))
    bg_ax.text(62.5, 6.75, "Predicate Node (P1–P5)", fontsize=8.8, color=TEXT_DARK, va="center")

    # Legend item 3: Logical Exit node
    bg_ax.add_patch(mpatches.Ellipse((79.1, 6.75), 2.1, 2.5, facecolor=WHITE, edgecolor=NODE_BORDER, linewidth=1.5, linestyle="--"))
    bg_ax.text(80.8, 6.75, "Logical Exit", fontsize=8.8, color=TEXT_DARK, va="center")

    # Legend item 4: Region badge
    bg_ax.text(
        90.8,
        6.75,
        "R#",
        fontsize=8.0,
        fontweight="bold",
        color=REGION_TEXT,
        ha="center",
        va="center",
        bbox=dict(boxstyle="round,pad=0.22,rounding_size=0.25", facecolor=REGION_BG, edgecolor=REGION_BORDER, linestyle="--"),
    )
    bg_ax.text(92.4, 6.75, "Region", fontsize=8.8, color=TEXT_DARK, va="center")

    # Save temporary high-res PNG, then convert cleanly to RGB JPG quality 95
    OUTPUT_JPG.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(TEMP_PNG, dpi=200, facecolor=WHITE)
    plt.close(fig)

    with Image.open(TEMP_PNG) as im:
        rgb = im.convert("RGB")
        rgb.save(OUTPUT_JPG, format="JPEG", quality=95, optimize=True)
    TEMP_PNG.unlink(missing_ok=True)
    print(f"Saved CFG image: {OUTPUT_JPG} ({OUTPUT_JPG.stat().st_size} bytes)")


if __name__ == "__main__":
    build_cfg_image()
