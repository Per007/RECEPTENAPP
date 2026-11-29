<script lang="ts" module>
  /** Cirkel als pad, zodat elk icoon uit alleen paden bestaat. */
  function circle(cx: number, cy: number, r: number): string {
    return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  }

  const ICONS = {
    home: ["M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"],
    book: ["M5 5a2 2 0 0 1 2-2h12v14H7a2 2 0 0 0-2 2z", "M5 19a2 2 0 0 0 2 2h12v-4", "M9 7h6"],
    plus: ["M12 5v14M5 12h14"],
    "plus-circle": [circle(12, 12, 9), "M12 8v8M8 12h8"],
    star: ["m12 3.2 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.2l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"],
    sliders: ["M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1", circle(15, 6, 2), circle(9, 12, 2), circle(17, 18, 2)],
    search: [circle(11, 11, 7), "m20 20-4-4"],
    clock: [circle(12, 12, 9), "M12 7v5l3.5 2"],
    users: [circle(9, 8, 3.5), "M2.5 20.5a6.5 6.5 0 0 1 13 0", "M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.5a6.5 6.5 0 0 1 3 6"],
    x: ["M6 6l12 12M18 6 6 18"],
    "arrow-left": ["M19 12H5M11 6l-6 6 6 6"],
    "arrow-right": ["M5 12h14M13 6l6 6-6 6"],
    check: ["m5 12.5 4.5 4.5L19 7"],
    copy: ["M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1z", "M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"],
    edit: ["M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z", "m14.5 7.5 3 3"],
    share: [circle(18, 5.5, 2.5), circle(6, 12, 2.5), circle(18, 18.5, 2.5), "m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"],
    trash: ["M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"],
    external: ["M14 4h6v6M20 4l-9 9", "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"],
    globe: [circle(12, 12, 9), "M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"],
    zoom: [circle(11, 11, 7), "m20 20-4-4M11 8v6M8 11h6"],
    pot: ["M4 10h16v5.5a4.5 4.5 0 0 1-4.5 4.5h-7A4.5 4.5 0 0 1 4 15.5z", "M2 10h20M9.5 6.5c0-1 1-1.5 1-2.5M14 6.5c0-1 1-1.5 1-2.5"],
    // Categorieën (zie CATEGORIES in $lib/db/types)
    "cat-hoofdgerecht": ["M4 17a8 8 0 0 1 16 0z", "M2.5 20h19", "M12 9V6.5M10.5 6.5h3"],
    "cat-voorgerecht": ["M6 3v5a3 3 0 0 0 6 0V3", "M9 3v18", "M17 21V3c-2.2 1.2-3 4-3 7 0 1.8 1 3 3 3"],
    "cat-dessert": ["M6 11l1.5 9h9L18 11", "M5.5 11a6.5 5 0 0 1 13 0z", circle(12, 4.2, 1.2), "M10 14l.5 3M14 14l-.5 3"],
    "cat-bijgerecht": ["M4 20 13 7.5a2.8 2.8 0 0 1 3.5 3.5z", "M15.5 8.5 19.5 4.5M16 7.5V4M17 9h3.5"],
    "cat-snack": ["M6 10l1.5 11h9L18 10", "M5 10a2.5 2.5 0 0 1 1.5-4.6A3 3 0 0 1 12 4a3 3 0 0 1 5.5 1.4A2.5 2.5 0 0 1 19 10z", "M10 10l.5 11M14 10l-.5 11"],
    "cat-drank": ["M4 4h16l-8 9z", "M12 13v7M8 20h8"],
    "cat-soep": ["M3 12h18a9 9 0 0 1-18 0z", "M8 8c-1-1.5 1-2.5 0-4M12 8c-1-1.5 1-2.5 0-4M16 8c-1-1.5 1-2.5 0-4"],
    "cat-salade": ["M5 19C5 9 11 4 20 4c0 9-5 15-15 15z", "M5 19 14 10"],
    "cat-ontbijt": ["M3 18h18", "M7 18a5 5 0 0 1 10 0", "M12 5v3M5.6 9.6l2.1 2.1M18.4 9.6l-2.1 2.1M2.5 14h2M19.5 14h2"],
    "cat-anders": ["M6 13.5a4 4 0 0 1 2.5-7.4 4 4 0 0 1 7 0 4 4 0 0 1 2.5 7.4V20H6z", "M6 17h12"],
    sparkles: ["M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z", "M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"],
    list: ["M9 6h11M9 12h11M9 18h11", circle(4.5, 6, 1), circle(4.5, 12, 1), circle(4.5, 18, 1)],
    // Algemeen (vervangen de emoji's in de app)
    camera: ["M3 8.5a2 2 0 0 1 2-2h2.5L9 4h6l1.5 2.5H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", circle(12, 13, 3.5)],
    image: ["M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", circle(9, 9.5, 1.5), "m21 15-4.5-4.5L6 20"],
    "wifi-off": ["M3 3l18 18", "M8.5 16a5 5 0 0 1 6-.8", "M5 12.5a10 10 0 0 1 4-2.3", "M15.5 10.5a10 10 0 0 1 3.5 2", "M2 9a15 15 0 0 1 3.8-2.6", "M11 5.1A15 15 0 0 1 22 9", "M12 19.5h.01"],
    alert: ["M10.3 4 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z", "M12 9.5v4", "M12 17h.01"],
    info: [circle(12, 12, 9), "M12 11v5", "M12 8h.01"],
    smartphone: ["M7.5 2.5h9a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2z", "M11 18h2"],
    palette: ["M12 3a9 9 0 0 0 0 18c1.1 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z", circle(7.5, 11.5, 1), circle(10, 7.5, 1), circle(15, 7.5, 1)],
    upload: ["M12 15V4", "m7.5 8.5 4.5-4.5 4.5 4.5", "M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"],
    download: ["M12 4v11", "m7.5 10.5 4.5 4.5 4.5-4.5", "M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"],
    folder: ["M3 6.5a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"],
    unlink: ["M9 17H7A5 5 0 0 1 7 7h2", "M15 7h2a5 5 0 0 1 0 10h-2", "M3 3l18 18"],
    "file-text": ["M6.5 2.5H14l5 5v12a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2z", "M14 2.5v5h5", "M8.5 13h7M8.5 17h4.5"],
    "chef-hat": ["M6 13.5a4 4 0 0 1 2.5-7.4 4 4 0 0 1 7 0 4 4 0 0 1 2.5 7.4V20H6z", "M6 17h12"],
    loader: ["M12 3a9 9 0 1 0 9 9"],
  } satisfies Record<string, string[]>;

  export type IconName = keyof typeof ICONS;
</script>

<script lang="ts">
  interface Props {
    name: IconName;
    size?: number;
    /** Gevuld (bijv. een volle ster voor een favoriet). */
    filled?: boolean;
    strokeWidth?: number;
  }

  let { name, size = 24, filled = false, strokeWidth = 2 }: Props = $props();
</script>

<svg
  class="icon"
  xmlns="http://www.w3.org/2000/svg"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill={filled ? "currentColor" : "none"}
  stroke="currentColor"
  stroke-width={strokeWidth}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  {#each ICONS[name] as d}
    <path {d} />
  {/each}
</svg>

<style>
  .icon {
    flex-shrink: 0;
    display: inline-block;
    vertical-align: middle;
  }
</style>
