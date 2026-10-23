<script lang="ts">
  import { locale } from '#lib/stores/preferences.store.ts';
  import { getJustifiedLayoutFromAssets } from '#lib/utils/layout-utils.ts';
  import type { AssetResponseDto } from '@immich/sdk';

  interface Props {
    assets: AssetResponseDto[];
    // Width of the grid, so the offsets here match the rows GalleryViewer renders.
    width: number;
    gridElement: HTMLElement | undefined;
  }

  let { assets, width, gridElement }: Props = $props();

  type Segment = { year: number; month: number; top: number };
  type Label = { text: string; y: number };

  const MIN_LABEL_SPACING = 20;

  // Same options GalleryViewer uses for its layout.
  const geometry = $derived(
    getJustifiedLayoutFromAssets(assets, {
      spacing: 2,
      heightTolerance: 0.5,
      rowHeight: Math.floor(width) < 850 ? 100 : 235,
      rowWidth: Math.floor(width),
    }),
  );
  const totalHeight = $derived(geometry.containerHeight);

  // First row of each month, in grid coordinates.
  const segments = $derived.by(() => {
    const result: Segment[] = [];
    if (width <= 0) {
      return result;
    }
    for (const [index, asset] of assets.entries()) {
      const date = new Date(asset.localDateTime);
      const year = date.getUTCFullYear();
      const month = date.getUTCMonth();
      const last = result.at(-1);
      if (!last || last.year !== year || last.month !== month) {
        result.push({ year, month, top: geometry.getTop(index) });
      }
    }
    return result;
  });

  let track: HTMLElement | undefined = $state();
  let trackHeight = $state(0);
  let position = $state(0);
  let isActive = $state(false);
  let isDragging = $state(false);

  const monthName = (segment: Segment, style: 'short' | 'long') =>
    new Date(Date.UTC(segment.year, segment.month, 1)).toLocaleString($locale, {
      month: style,
      timeZone: 'UTC',
    });

  // Years first, then months wherever they fit between what is already placed.
  const labels = $derived.by(() => {
    if (totalHeight <= 0 || trackHeight <= 0) {
      return [] as Label[];
    }
    const toY = (segment: Segment) => (segment.top / totalHeight) * trackHeight;
    const placed: Label[] = [];
    const fits = (y: number) => placed.every((label) => Math.abs(label.y - y) >= MIN_LABEL_SPACING);

    for (const [index, segment] of segments.entries()) {
      if (index === 0 || segments[index - 1].year !== segment.year) {
        const y = toY(segment);
        if (fits(y)) {
          placed.push({ text: String(segment.year), y });
        }
      }
    }
    for (const [index, segment] of segments.entries()) {
      if (index === 0 || segments[index - 1].year !== segment.year) {
        continue;
      }
      const y = toY(segment);
      if (fits(y)) {
        placed.push({ text: monthName(segment, 'short'), y });
      }
    }
    return placed;
  });

  const gridTop = () => (gridElement ? gridElement.getBoundingClientRect().top + window.scrollY : 0);
  const trackTop = () => track?.getBoundingClientRect().top ?? 0;

  const update = () => {
    position = Math.min(Math.max(window.scrollY + trackTop() - gridTop(), 0), totalHeight);
  };

  const current = $derived.by(() => {
    let found: Segment | undefined;
    for (const segment of segments) {
      if (segment.top > position) {
        break;
      }
      found = segment;
    }
    return found ?? segments[0];
  });

  const indicatorY = $derived(totalHeight > 0 ? (position / totalHeight) * trackHeight : 0);

  const scrollToPointer = (event: PointerEvent) => {
    const fraction = Math.min(Math.max((event.clientY - trackTop()) / trackHeight, 0), 1);
    window.scrollTo({ top: fraction * totalHeight + gridTop() - trackTop() });
  };

  const onPointerDown = (event: PointerEvent) => {
    isDragging = true;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    scrollToPointer(event);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (isDragging) {
      scrollToPointer(event);
    }
  };

  const onPointerUp = () => (isDragging = false);

  $effect(() => {
    // Re-measure when the grid grows as pages load.
    void totalHeight;
    update();
  });
</script>

<svelte:window onscroll={update} onresize={update} />

{#if segments.length > 0}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    bind:this={track}
    bind:clientHeight={trackHeight}
    class="fixed inset-e-0 top-(--navbar-height) bottom-0 z-1 w-14 touch-none select-none max-md:top-(--navbar-height-md)"
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerUp}
    onpointerenter={() => (isActive = true)}
    onpointerleave={() => (isActive = false)}
  >
    {#each labels as label (label.y)}
      <div
        class="pointer-events-none absolute inset-e-2 -translate-y-1/2 text-xs text-gray-500 dark:text-gray-400"
        style:top={label.y + 'px'}
      >
        {label.text}
      </div>
    {/each}

    <div class="pointer-events-none absolute inset-e-0 h-0.5 w-3 bg-primary" style:top={indicatorY + 'px'}></div>

    {#if (isActive || isDragging) && current}
      <div
        class="pointer-events-none absolute inset-e-4 -translate-y-1/2 rounded-md bg-primary px-2 py-1 text-xs whitespace-nowrap text-light shadow"
        style:top={indicatorY + 'px'}
      >
        {monthName(current, 'long')}
        {current.year}
      </div>
    {/if}
  </div>
{/if}
