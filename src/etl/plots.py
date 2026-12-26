"""Before/after rainfall boxplots for the ETL report."""

import numpy as np
from matplotlib.figure import Figure
from matplotlib.ticker import FuncFormatter


def boxplots(before, after, fences, path):
    series = [s[s >= 0.1] for s in (before, after)]
    figure = Figure(figsize=(11, 5.9), facecolor="white")
    axes = figure.subplots(1, 2)
    figure.subplots_adjust(left=0.075, right=0.975, bottom=0.25, top=0.72, wspace=0.23)
    ink, muted = "#152F48", "#445D71"
    colors = ["#5874A7", "#007C70"]
    figure.text(0.068, 0.91, "Intensitas hujan sebelum dan sesudah koreksi", color=ink,
                fontsize=18, weight="bold")
    figure.text(0.068, 0.847, "Jawa Barat   /   12 lokasi   /   Jam dengan presipitasi ≥ 0,1 mm",
                fontsize=11, color=muted)
    fence = fences["upper"]
    labels = [f"{label}\n{len(s):,} jam".replace(",", ".")
              for label, s in zip(["Sumber", "Hasil ETL"], series)]
    for ax, title, limit in zip(axes, ["Sebaran utama", "Rentang penuh"],
                                [fence * 1.18, max(s.max() for s in series) * 1.08]):
        artists = ax.boxplot(series, widths=0.46, patch_artist=True, showfliers=False,
                             medianprops={"color": ink, "linewidth": 2.1},
                             whiskerprops={"color": muted}, capprops={"color": muted})
        for i, (s, color, box) in enumerate(zip(series, colors, artists["boxes"]), 1):
            box.set(facecolor=color + "38", edgecolor=color, linewidth=1.7)
            q1, q3 = s.quantile([0.25, 0.75])
            extremes = s[s > q3 + 1.5 * (q3 - q1)].unique()
            ax.scatter(np.full(len(extremes), i), extremes, color=color, alpha=0.55,
                       s=8, linewidths=0)
        ax.axhline(fence, color="#A84E15", lw=1.4, linestyle="--")
        ax.set_xticks([1, 2], labels)
        ax.set_ylim(0, limit)
        ax.set_ylabel("Presipitasi (mm/jam)", color=muted)
        ax.set_title(title, color=ink, loc="left", pad=12, weight="bold", fontsize=12)
        ax.yaxis.set_major_formatter(FuncFormatter(lambda x, _: f"{x:g}".replace(".", ",")))
        ax.tick_params(length=0, pad=7, colors=muted)
        ax.spines[:].set_visible(False)
        ax.grid(axis="y", color="#DCE5EC", linewidth=0.8)
        ax.set_axisbelow(True)
    threshold = f"{fence:g}".replace(".", ",")
    figure.text(0.068, 0.097, f"Garis putus-putus menunjukkan batas atas IQR 2024 ({threshold} mm/jam)."
                " Semua nilai ekstrem dipertahankan.", color="#924312", fontsize=10)
    figure.text(0.068, 0.045, "Kotak dan kumis dihitung per kelompok. Titik menunjukkan nilai ekstrem unik."
                "   •   Sumber data cuaca Open-Meteo.", color=muted, fontsize=9)
    figure.savefig(path, dpi=150)
