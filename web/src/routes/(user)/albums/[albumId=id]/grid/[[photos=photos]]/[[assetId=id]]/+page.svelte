<script lang="ts">
  import ActionMenuItem from '#lib/components/ActionMenuItem.svelte';
  import HeaderActionButton from '#lib/components/HeaderActionButton.svelte';
  import OnEvents from '#lib/components/OnEvents.svelte';
  import AlbumMap from '#lib/components/album-page/AlbumMap.svelte';
  import AlbumSummary from '#lib/components/album-page/AlbumSummary.svelte';
  import ControlAppBar from '#lib/components/shared-components/ControlAppBar.svelte';
  import UserAvatar from '#lib/components/shared-components/UserAvatar.svelte';
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import MenuOption from '#lib/components/shared-components/context-menu/MenuOption.svelte';
  import GalleryViewer from '#lib/components/shared-components/gallery-viewer/GalleryViewer.svelte';
  import AssetSelectControlBar from '#lib/components/timeline/AssetSelectControlBar.svelte';
  import Timeline from '#lib/components/timeline/Timeline.svelte';
  import ChangeDate from '#lib/components/timeline/actions/ChangeDateAction.svelte';
  import ChangeDescription from '#lib/components/timeline/actions/ChangeDescriptionAction.svelte';
  import ChangeLocation from '#lib/components/timeline/actions/ChangeLocationAction.svelte';
  import DeleteAssets from '#lib/components/timeline/actions/DeleteAssetsAction.svelte';
  import DownloadAction from '#lib/components/timeline/actions/DownloadAction.svelte';
  import FavoriteAction from '#lib/components/timeline/actions/FavoriteAction.svelte';
  import SetVisibilityAction from '#lib/components/timeline/actions/SetVisibilityAction.svelte';
  import { AssetMultiSelectManager, assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { eventManager } from '#lib/managers/event-manager.svelte.ts';
  import { featureFlagsManager } from '#lib/managers/feature-flags-manager.svelte.ts';
  import type { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
  import type { Viewport } from '#lib/managers/timeline-manager/types.ts';
  import { userPreferencesManager } from '#lib/managers/user-preferences-manager.svelte.ts';
  import { getAlbumInfoQuery, invalidateAlbum } from '#lib/queries/album.query.ts';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { Route } from '#lib/route.ts';
  import { getAlbumActions, getAlbumAssetsActions, isAlbumEditor, isAlbumOwner } from '#lib/services/album.service.ts';
  import { getGlobalActions } from '#lib/services/app.service.ts';
  import { getAssetBulkActions } from '#lib/services/asset.service.ts';
  import { AlbumPageView, setAlbumPageView } from '#lib/stores/preferences.store.ts';
  import { SlideshowNavigation, SlideshowState, slideshowStore } from '#lib/stores/slideshow.store.ts';
  import { handlePromiseError } from '#lib/utils.ts';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { toTimelineAsset } from '#lib/utils/timeline-util.ts';
  import { AlbumUserRole, AssetVisibility, searchAssets, updateAlbumInfo, type AssetResponseDto } from '@immich/sdk';
  import { ActionButton, CommandPaletteDefaultProvider, IconButton, LoadingSpinner, toastManager } from '@immich/ui';
  import {
    mdiAccountEye,
    mdiAccountEyeOutline,
    mdiArrowLeft,
    mdiDotsHorizontal,
    mdiDotsVertical,
    mdiImageOutline,
    mdiImagePlusOutline,
    mdiLink,
    mdiPresentationPlay,
    mdiSelectAll,
    mdiTimelineClockOutline,
  } from '@mdi/js';
  import { onDestroy, onMount } from 'svelte';
  import { t } from 'svelte-i18n';
  import { goto } from '$app/navigation';
  import AlbumDescription from '../../../[[photos=photos]]/[[assetId=id]]/AlbumDescription.svelte';
  import AlbumTitle from '../../../[[photos=photos]]/[[assetId=id]]/AlbumTitle.svelte';
  import type { PageProps } from './$types';
  import AlbumGridScrubber from './AlbumGridScrubber.svelte';

  let { params }: PageProps = $props();

  const queries = {
    album: createPreloadedQuery(() => getAlbumInfoQuery(params.albumId)),
  };
  const album = $derived(queries.album.data);
  const viewport: Viewport = $state({ width: 0, height: 0 });

  let assets: AssetResponseDto[] = $state([]);
  let nextPage = $state(1);
  let isLoading = $state(false);
  let gridElement: HTMLElement | undefined = $state();

  // "Add photos" swaps the grid for the album's timeline in selection mode, as the album page does.
  let selecting = $state(false);
  let selectingCover = $state(false);
  let timelineManager = $state<TimelineManager>() as TimelineManager;
  const selectionManager = new AssetMultiSelectManager();
  const selectOptions = $derived({
    visibility: AssetVisibility.Timeline,
    withPartners: true,
    timelineAlbumId: album.id,
  });

  // Flat view of the whole album: one justified grid with no date headers.
  // The scrubber needs every photo's date to lay out its labels, so all pages are loaded up front.
  const loadNextPage = async () => {
    if (!nextPage || isLoading) {
      return;
    }
    isLoading = true;

    try {
      const { assets: result } = await searchAssets({
        metadataSearchDto: { albumIds: [album.id], order: album.order, page: nextPage, size: 1000, withExif: true },
      });
      assets.push(...result.items);
      nextPage = Number(result.nextPage) || 0;
    } catch (error) {
      handleError(error, $t('loading_search_results_failed'));
      nextPage = 0;
    } finally {
      isLoading = false;
    }
  };

  const loadAll = async () => {
    while (nextPage) {
      await loadNextPage();
    }
  };

  const reload = async () => {
    assets = [];
    nextPage = 1;
    await loadAll();
  };

  const onAssetDelete = (assetIds: string[]) => {
    const assetIdSet = new Set(assetIds);
    assets = assets.filter((asset) => !assetIdSet.has(asset.id));
  };

  const handleSetVisibility = (assetIds: string[]) => {
    assetMultiSelectManager.clear();
    onAssetDelete(assetIds);
  };

  const onAlbumRemoveAssets = ({ assetIds, albumIds }: { assetIds: string[]; albumIds: string[] }) => {
    if (albumIds.includes(album.id)) {
      assetMultiSelectManager.clear();
      onAssetDelete(assetIds);
    }
  };

  const handleSelectAll = () => {
    assetMultiSelectManager.selectAssets(assets.map((asset) => toTimelineAsset(asset)));
  };

  const { slideshowState, slideshowNavigation } = slideshowStore;
  const { Cast } = $derived(getGlobalActions($t));
  const Actions = $derived(getAlbumActions($t, album));
  const isOwned = $derived(isAlbumOwner(album));
  const isEditor = $derived(isAlbumEditor(album));
  const { AddAssets, Upload } = $derived(getAlbumAssetsActions($t, album, selectionManager.assets));

  const containsEditors = $derived(album.shared && album.albumUsers.some(({ role }) => role === AlbumUserRole.Editor));
  const showAlbumUsers = $derived(userPreferencesManager.showAssetOwners);
  const albumUsers = $derived(showAlbumUsers && containsEditors ? album.albumUsers.map(({ user }) => user) : []);

  const handleUpdateThumbnail = async (assetId: string) => {
    try {
      const response = await updateAlbumInfo({ id: album.id, updateAlbumDto: { albumThumbnailAssetId: assetId } });
      eventManager.emit('AlbumUpdate', response);
      toastManager.primary($t('album_cover_updated'));
    } catch (error) {
      handleError(error, $t('errors.unable_to_update_album_cover'));
    }
    selectingCover = false;
    assetMultiSelectManager.clear();
  };

  const albumHasViewers = $derived(album.albumUsers.some(({ role }) => role === AlbumUserRole.Viewer));

  const startSelecting = () => {
    assetMultiSelectManager.clear();
    selecting = true;
  };

  const stopSelecting = () => {
    selectionManager.clear();
    selecting = false;
  };

  const onAlbumAddAssets = async ({ albumIds }: { albumIds: string[]; assetIds: string[] }) => {
    if (!albumIds.includes(album.id)) {
      return;
    }
    stopSelecting();
    await invalidateAlbum(album.id);
    await reload();
  };

  const handleStartSlideshow = () => {
    const asset =
      $slideshowNavigation === SlideshowNavigation.Shuffle
        ? assets[Math.floor(Math.random() * assets.length)]
        : assets[0];
    if (asset) {
      handlePromiseError(
        assetViewerManager.setAssetId(asset.id).then(() => ($slideshowState = SlideshowState.PlaySlideshow)),
      );
    }
  };

  const closeGrid = () => goto(Route.albums());

  const showTimeline = () => {
    setAlbumPageView(album.id, AlbumPageView.Timeline);
    return goto(Route.viewAlbum({ id: album.id }));
  };

  onMount(() => loadAll());

  onDestroy(() => {
    assetMultiSelectManager.clear();
    selectionManager.clear();
  });
</script>

<OnEvents {onAlbumRemoveAssets} {onAlbumAddAssets} />

{#if selecting}
  <main class="relative h-dvh overflow-hidden px-2 pt-(--navbar-height) max-md:pt-(--navbar-height-md) md:px-6">
    <Timeline
      enableRouting={false}
      {album}
      bind:timelineManager
      options={selectOptions}
      assetInteraction={selectionManager}
      isSelectionMode={true}
      singleSelect={false}
      showArchiveIcon={false}
      onEscape={stopSelecting}
    />
  </main>

  <ControlAppBar onClose={stopSelecting}>
    {#snippet leading()}
      <p class="text-lg dark:text-immich-dark-fg">
        {#if selectionManager.selectionActive}
          {$t('selected_count', { values: { count: selectionManager.assets.length } })}
        {:else}
          {$t('add_to_album')}
        {/if}
      </p>
    {/snippet}

    {#snippet trailing()}
      <HeaderActionButton action={Upload} />
      <HeaderActionButton action={AddAssets} />
    {/snippet}
  </ControlAppBar>
{:else if selectingCover}
  <main class="relative h-dvh overflow-hidden px-2 pt-(--navbar-height) max-md:pt-(--navbar-height-md) md:px-6">
    <Timeline
      enableRouting={false}
      {album}
      bind:timelineManager
      options={{ albumId: album.id, order: album.order }}
      assetInteraction={assetMultiSelectManager}
      isSelectionMode={true}
      singleSelect={true}
      showArchiveIcon={true}
      onSelect={({ id }) => handleUpdateThumbnail(id)}
      onEscape={() => (selectingCover = false)}
    />
  </main>

  <ControlAppBar onClose={() => (selectingCover = false)}>
    {#snippet leading()}
      {$t('select_album_cover')}
    {/snippet}
  </ControlAppBar>
{:else}
  <AlbumGridScrubber {assets} width={viewport.width} {gridElement} />

  <section
    class="mt-(--navbar-height) mb-12 px-2 max-md:mt-(--navbar-height-md) md:ps-6 md:pe-16"
    bind:clientHeight={viewport.height}
    bind:clientWidth={viewport.width}
  >
    <section class="pt-4 md:pt-8">
      <AlbumTitle id={album.id} albumName={album.albumName} {isEditor} />

      {#if album.assetCount > 0}
        <AlbumSummary {album} />
      {/if}

      {#if album.albumUsers.length > 1 || (album.hasSharedLink && isOwned)}
        <div class="my-3 flex gap-x-1">
          <button
            class="flex gap-x-1"
            type="button"
            onclick={(event) => Actions.Options.onAction({ event, action: Actions.Options })}
          >
            {#each album.albumUsers.filter(({ role }) => role === AlbumUserRole.Editor || role === AlbumUserRole.Owner) as { user } (user.id)}
              <UserAvatar {user} size="md" />
            {/each}

            {#if albumHasViewers}
              <IconButton
                shape="round"
                color="secondary"
                size="medium"
                aria-label={$t('view_all_users')}
                icon={mdiDotsHorizontal}
              />
            {/if}

            {#if album.hasSharedLink && isOwned}
              <IconButton
                aria-label={$t('shared_link_manage_links')}
                color="secondary"
                size="medium"
                shape="round"
                icon={mdiLink}
              />
            {/if}
          </button>

          <ActionButton action={Actions.Share} />
        </div>
      {/if}

      <AlbumDescription id={album.id} {isEditor} description={album.description} />
    </section>

    <div bind:this={gridElement}>
      <GalleryViewer
        {assets}
        assetInteraction={assetMultiSelectManager}
        showArchiveIcon={true}
        {albumUsers}
        {viewport}
        onReload={reload}
        slidingWindowOffset={0}
      />
    </div>

    {#if isLoading}
      <div class="flex items-center justify-center py-16">
        <LoadingSpinner size="giant" />
      </div>
    {/if}
  </section>

  <section>
    {#if assetMultiSelectManager.selectionActive}
      <div class="fixed inset-s-0 top-0 z-2 w-full">
        <AssetSelectControlBar>
          {@const Actions = getAssetBulkActions($t, album)}
          <CommandPaletteDefaultProvider name={$t('assets')} actions={Object.values(Actions)} />

          <ActionButton action={Actions.CreateSharedLink} />
          <IconButton
            shape="round"
            color="secondary"
            variant="ghost"
            aria-label={$t('select_all')}
            icon={mdiSelectAll}
            onclick={handleSelectAll}
          />
          <ActionButton action={Actions.AddToAlbum} />
          {#if assetMultiSelectManager.isAllUserOwned}
            <FavoriteAction
              removeFavorite={assetMultiSelectManager.isAllFavorite}
              onFavorite={(ids, isFavorite) => {
                for (const id of ids) {
                  const asset = assets.find((asset) => asset.id === id);
                  if (asset) {
                    asset.isFavorite = isFavorite;
                  }
                }
              }}
            />
          {/if}
          <ButtonContextMenu icon={mdiDotsVertical} title={$t('menu')}>
            <DownloadAction menuItem filename={album.albumName} />
            {#if assetMultiSelectManager.isAllUserOwned}
              <ChangeDate menuItem />
              <ChangeDescription menuItem />
              <ChangeLocation menuItem />
              <ActionMenuItem action={Actions.Archive} />
              <ActionMenuItem action={Actions.Unarchive} />
              <SetVisibilityAction menuItem onVisibilitySet={handleSetVisibility} />
            {/if}
            {#if assetMultiSelectManager.assets.length === 1}
              <MenuOption
                text={$t('set_as_album_cover')}
                icon={mdiImageOutline}
                onClick={() => handleUpdateThumbnail(assetMultiSelectManager.assets[0].id)}
              />
            {/if}

            <ActionMenuItem action={Actions.Tag} />
            <ActionMenuItem action={Actions.RemoveFromAlbum} />
            {#if assetMultiSelectManager.isAllUserOwned}
              <DeleteAssets menuItem {onAssetDelete} onUndoDelete={reload} />
            {/if}
          </ButtonContextMenu>
        </AssetSelectControlBar>
      </div>
    {:else}
      <div class="fixed inset-s-0 top-0 z-2 w-full">
        <ControlAppBar onClose={closeGrid} backIcon={mdiArrowLeft}>
          {#snippet trailing()}
            <ActionButton action={Cast} />

            {#if isEditor}
              <IconButton
                variant="ghost"
                shape="round"
                color="secondary"
                aria-label={$t('add_photos')}
                onclick={startSelecting}
                icon={mdiImagePlusOutline}
              />
            {/if}

            <ActionButton action={Actions.Share} />

            {#if featureFlagsManager.value.map}
              <AlbumMap {album} />
            {/if}

            {#if album.assetCount > 0}
              <IconButton
                shape="round"
                variant="ghost"
                color="secondary"
                aria-label={$t('slideshow')}
                onclick={handleStartSlideshow}
                icon={mdiPresentationPlay}
              />
              <IconButton
                shape="round"
                variant="ghost"
                color="secondary"
                aria-label={$t('album_timeline_view')}
                onclick={showTimeline}
                icon={mdiTimelineClockOutline}
              />
            {/if}
            <ActionButton action={Actions.Download} />

            {#if isOwned || album.albumUsers.length > 1}
              <ButtonContextMenu
                icon={mdiDotsVertical}
                title={$t('album_options')}
                color="secondary"
                offset={{ x: 175, y: 25 }}
              >
                {#if containsEditors}
                  <MenuOption
                    icon={showAlbumUsers ? mdiAccountEye : mdiAccountEyeOutline}
                    text={showAlbumUsers ? $t('hide_asset_owners') : $t('view_asset_owners')}
                    onClick={() => (userPreferencesManager.showAssetOwners = !userPreferencesManager.showAssetOwners)}
                  />
                {/if}
                <ActionMenuItem action={Actions.Options} />
                {#if isOwned && album.assetCount > 0}
                  <MenuOption
                    icon={mdiImageOutline}
                    text={$t('select_album_cover')}
                    onClick={() => {
                      assetMultiSelectManager.clear();
                      selectingCover = true;
                    }}
                  />
                {/if}
                <ActionMenuItem action={Actions.Delete} />
                <ActionMenuItem action={Actions.Leave} />
              </ButtonContextMenu>
            {/if}
          {/snippet}
        </ControlAppBar>
      </div>
    {/if}
  </section>
{/if}
