import { redirect } from '@sveltejs/kit';
import { getAlbumInfoQuery } from '$lib/queries/album.query';
import { queryClient } from '$lib/queries/client';
import { Route } from '$lib/route';
import { AlbumPageView, getAlbumPageView } from '$lib/stores/preferences.store';
import { authenticate } from '$lib/utils/auth';
import type { PageLoad } from './$types';

export const load = (async ({ params, url }) => {
  await authenticate(url);

  const album = await queryClient.query(getAlbumInfoQuery(params.albumId));

  // Only the bare album URL follows the preference; a link to a specific photo opens the timeline.
  if (!params.photos && !params.assetId && album.assetCount > 0 && getAlbumPageView(album.id) === AlbumPageView.Grid) {
    redirect(307, `${Route.viewAlbum({ id: album.id })}/grid`);
  }

  return {
    meta: {
      title: album.albumName,
    },
  };
}) satisfies PageLoad;
