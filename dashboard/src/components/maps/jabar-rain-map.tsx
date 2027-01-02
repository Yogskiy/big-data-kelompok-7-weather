"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import jabarGeoJson from "@/lib/geo/jawa-barat.json";
import type { CityRainSummary } from "@/lib/types/overview";
import { cn, formatMmId, formatPercentId } from "@/lib/utils";
import { RotateCcw } from "lucide-react";

export interface JabarRainMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
  flyTo: (longitude: number, latitude: number) => void;
}

interface JabarRainMapProps {
  cities: CityRainSummary[];
  highlightedCity: string | null;
  onSelectCity?: (city: string) => void;
  heightClass?: string;
  hideInternalReset?: boolean;
}

const DEFAULT_CENTER: [number, number] = [107.62, -6.92];
const DEFAULT_ZOOM = 7.35;
const JABAR_BOUNDS: [[number, number], [number, number]] = [
  [106.35, -7.75],
  [108.88, -5.92],
];

const MAJOR_LABELS = new Set(["Bogor", "Bandung", "Cirebon"]);

function buildCityFeatureCollection(
  cities: CityRainSummary[],
  highlightedCity: string | null,
) {
  return {
    type: "FeatureCollection" as const,
    features: cities.map((item) => ({
      type: "Feature" as const,
      properties: {
        city: item.city,
        region: item.region,
        rainFrequencyPct: item.rainFrequencyPct,
        rainLabel: formatPercentId(item.rainFrequencyPct, 2),
        totalPrecipLabel: formatMmId(item.totalPrecipMm, 0),
        isHighlighted: item.city === highlightedCity,
        showStaticLabel:
          item.city === highlightedCity || MAJOR_LABELS.has(item.city),
      },
      geometry: {
        type: "Point" as const,
        coordinates: [item.longitude, item.latitude] as [number, number],
      },
    })),
  };
}

export const JabarRainMap = forwardRef<JabarRainMapHandle, JabarRainMapProps>(
  function JabarRainMap(
    {
      cities,
      highlightedCity,
      onSelectCity,
      heightClass = "h-[220px] sm:h-[260px] xl:h-[236px]",
      hideInternalReset = false,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<maplibregl.Map | null>(null);
    const popupRef = useRef<maplibregl.Popup | null>(null);
    const onSelectRef = useRef(onSelectCity);
    const [webglFailed, setWebglFailed] = useState(false);

    useEffect(() => {
      onSelectRef.current = onSelectCity;
    }, [onSelectCity]);

    const activeHighlight = highlightedCity ?? cities[0]?.city ?? null;
    const activeCityObj = useMemo(
      () => cities.find((c) => c.city === activeHighlight) ?? cities[0] ?? null,
      [cities, activeHighlight],
    );

    const cityGeoJson = useMemo(
      () => buildCityFeatureCollection(cities, activeHighlight),
      [cities, activeHighlight],
    );

    const resetBounds = () => {
      mapRef.current?.fitBounds(JABAR_BOUNDS, {
        padding: { top: 24, bottom: 34, left: 20, right: 20 },
        duration: 300,
      });
    };

    useImperativeHandle(ref, () => ({
      zoomIn: () => mapRef.current?.zoomIn({ duration: 220 }),
      zoomOut: () => mapRef.current?.zoomOut({ duration: 220 }),
      resetView: resetBounds,
      flyTo: (longitude: number, latitude: number) => {
        const map = mapRef.current;
        if (!map) return;
        map.easeTo({
          center: [longitude, latitude],
          zoom: Math.max(map.getZoom(), 8.2),
          duration: 360,
        });
      },
    }));

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      maplibregl.setWorkerUrl("/maplibre-gl-worker.js");

      let map: maplibregl.Map;
      try {
        map = new maplibregl.Map({
          container,
          center: DEFAULT_CENTER,
          zoom: DEFAULT_ZOOM,
          minZoom: 6.4,
          maxZoom: 10.8,
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          style: {
            version: 8,
            sources: {
              jabar: {
                type: "geojson",
                data: jabarGeoJson as unknown as GeoJSON.FeatureCollection,
              },
              cities: {
                type: "geojson",
                data: cityGeoJson as unknown as GeoJSON.FeatureCollection,
              },
            },
            layers: [
              {
                id: "water-bg",
                type: "background",
                paint: { "background-color": "#E6ECEF" },
              },
              {
                id: "map-grid",
                type: "line",
                source: "jabar",
                filter: ["==", ["get", "role"], "grid"],
                paint: {
                  "line-color": "#D6DFE4",
                  "line-width": 0.9,
                  "line-dasharray": [2, 3],
                },
              },
              {
                id: "neighbor-fill",
                type: "fill",
                source: "jabar",
                filter: ["==", ["get", "role"], "neighbor"],
                paint: { "fill-color": "#EFECE2" },
              },
              {
                id: "neighbor-outline",
                type: "line",
                source: "jabar",
                filter: ["==", ["get", "role"], "neighbor"],
                paint: { "line-color": "#D4D0C2", "line-width": 1 },
              },
              {
                id: "jabar-fill",
                type: "fill",
                source: "jabar",
                filter: ["==", ["get", "role"], "jawa_barat"],
                paint: { "fill-color": "#E6ECE3" },
              },
              {
                id: "jabar-outline",
                type: "line",
                source: "jabar",
                filter: ["==", ["get", "role"], "jawa_barat"],
                paint: { "line-color": "#112D2A", "line-width": 1.4 },
              },
              {
                id: "cities-regular",
                type: "circle",
                source: "cities",
                filter: ["==", ["get", "isHighlighted"], false],
                paint: {
                  "circle-radius": 5,
                  "circle-color": "#112D2A",
                  "circle-stroke-color": "#FBFBF7",
                  "circle-stroke-width": 1.4,
                },
              },
              {
                id: "cities-highlight-ring",
                type: "circle",
                source: "cities",
                filter: ["==", ["get", "isHighlighted"], true],
                paint: {
                  "circle-radius": 11,
                  "circle-color": "rgba(206, 80, 46, 0.14)",
                  "circle-stroke-color": "#CE502E",
                  "circle-stroke-width": 1.4,
                },
              },
              {
                id: "cities-highlight-dot",
                type: "circle",
                source: "cities",
                filter: ["==", ["get", "isHighlighted"], true],
                paint: {
                  "circle-radius": 6,
                  "circle-color": "#CE502E",
                  "circle-stroke-color": "#FBFBF7",
                  "circle-stroke-width": 1.8,
                },
              },
            ],
          },
        });
      } catch {
        queueMicrotask(() => setWebglFailed(true));
        return;
      }

      mapRef.current = map;

      const popup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 12,
        className: "jabar-editorial-popup",
      });
      popupRef.current = popup;

      const interactiveLayers = ["cities-regular", "cities-highlight-dot"];

      const handleEnter = (e: maplibregl.MapLayerMouseEvent) => {
        map.getCanvas().style.cursor = "pointer";
        const feature = e.features?.[0];
        if (!feature || feature.geometry.type !== "Point") return;
        const props = feature.properties ?? {};
        const coords = feature.geometry.coordinates as [number, number];
        popup
          .setLngLat(coords)
          .setHTML(
            `<div style="font-family:Inter,sans-serif;font-size:12px;color:#FBFBF7;background:#112D2A;padding:6px 10px;border-radius:2px;">` +
              `<div style="font-weight:600;">${props.city}</div>` +
              `<div style="font-variant-numeric:tabular-nums;">Frekuensi hujan: <strong>${props.rainLabel}</strong></div>` +
              `<div style="opacity:0.8;font-size:11px;">${props.region} · ${props.totalPrecipLabel}</div>` +
              `</div>`,
          )
          .addTo(map);
      };

      const handleLeave = () => {
        map.getCanvas().style.cursor = "";
        popup.remove();
      };

      const handleClick = (e: maplibregl.MapLayerMouseEvent) => {
        const feature = e.features?.[0];
        const city = feature?.properties?.city as string | undefined;
        if (city && onSelectRef.current) {
          onSelectRef.current(city);
        }
      };

      for (const layerId of interactiveLayers) {
        map.on("mouseenter", layerId, handleEnter);
        map.on("mouseleave", layerId, handleLeave);
        map.on("click", layerId, handleClick);
      }

      let hasUserMoved = false;
      const markMoved = () => {
        hasUserMoved = true;
      };
      map.on("dragstart", markMoved);
      map.on("zoomstart", (ev) => {
        if (ev.originalEvent) hasUserMoved = true;
      });

      map.on("load", () => {
        map.resize();
        map.fitBounds(JABAR_BOUNDS, {
          padding: { top: 24, bottom: 34, left: 20, right: 20 },
          duration: 0,
        });
      });

      let rafId: number | null = null;
      const observer = new ResizeObserver(() => {
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (container.isConnected && container.clientWidth > 0) {
            map.resize();
            if (!hasUserMoved && map.isStyleLoaded()) {
              map.fitBounds(JABAR_BOUNDS, {
                padding: { top: 24, bottom: 34, left: 20, right: 20 },
                duration: 0,
              });
            }
          }
        });
      });
      observer.observe(container);

      return () => {
        if (rafId !== null) cancelAnimationFrame(rafId);
        observer.disconnect();
        popup.remove();
        map.remove();
        mapRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;
      const updateSource = () => {
        const src = map.getSource("cities") as
          | maplibregl.GeoJSONSource
          | undefined;
        if (src) {
          src.setData(cityGeoJson as unknown as GeoJSON.FeatureCollection);
        }
      };
      if (map.isStyleLoaded()) {
        updateSource();
      } else {
        map.once("load", updateSource);
      }
    }, [cityGeoJson]);

    if (webglFailed) {
      return (
        <div
          className={cn(
            "relative w-full border-y border-outline bg-map-water p-4 flex flex-col justify-between",
            heightClass,
          )}
        >
          <span className="font-caption text-[12px] text-on-surface-muted">
            Peta WebGL tidak didukung di browser ini · Daftar 12 titik aktif di
            panel peringkat
          </span>
          {activeCityObj ? (
            <div className="self-center px-3 py-1.5 rounded-sm bg-primary text-on-primary text-[12.5px] font-semibold tabular-nums">
              {activeCityObj.city}{" "}
              {formatPercentId(activeCityObj.rainFrequencyPct, 2)}
            </div>
          ) : null}
          <span className="self-end font-caption text-[11px] text-on-surface-muted">
            Batas wilayah · Natural Earth
          </span>
        </div>
      );
    }

    return (
      <div
        className={cn(
          "relative w-full border-y border-outline bg-map-water overflow-hidden",
          heightClass,
        )}
      >
        <div
          ref={containerRef}
          className="w-full h-full"
          role="region"
          aria-label="Peta interaktif sebaran frekuensi hujan 12 wilayah Jawa Barat"
        />

        {/* North arrow + Optional internal reset button */}
        <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5 pointer-events-auto">
          {!hideInternalReset ? (
            <button
              type="button"
              onClick={resetBounds}
              title="Atur ulang posisi peta"
              aria-label="Atur ulang posisi peta"
              className="h-7 w-7 inline-flex items-center justify-center rounded-sm border border-outline bg-surface/90 text-on-surface-muted hover:text-on-surface hover:border-primary transition-colors duration-[120ms] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
          <span className="px-1.5 py-0.5 rounded-sm bg-surface/85 font-caption text-[11px] font-semibold text-on-surface-muted select-none">
            U ↑
          </span>
        </div>

        {/* Highlighted city badge */}
        {activeCityObj ? (
          <div className="absolute bottom-2.5 left-2.5 z-10 pointer-events-none flex items-center gap-2">
            <div className="px-2.5 py-1 rounded-sm bg-primary text-on-primary text-[12px] font-semibold tabular-nums shadow-xs">
              <span className="inline-block w-2 h-2 rounded-full bg-accent mr-1.5 align-middle" />
              {activeCityObj.city}{" "}
              {formatPercentId(activeCityObj.rainFrequencyPct, 2)}
            </div>
          </div>
        ) : null}

        {/* Attribution */}
        <span className="absolute bottom-2.5 right-2.5 z-10 pointer-events-none font-caption text-[10.5px] text-on-surface-muted bg-map-water/85 px-1.5 py-0.5 rounded-sm">
          Batas wilayah · Natural Earth
        </span>
      </div>
    );
  },
);
