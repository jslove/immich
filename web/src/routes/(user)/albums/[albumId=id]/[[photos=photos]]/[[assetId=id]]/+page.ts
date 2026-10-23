import { getAlbumInfoQuery } from '#lib/queries/album.query.ts';
import { queryClient } from '#lib/queries/client.ts';
import { Route } from '#lib/route.ts';
import { AlbumPageView, getAlbumPageView } from '#lib/stores/preferences.store.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const load = (async ({ params, url }) => {
  await authenticate(url);

  const album = await queryClient.query({ ...getAlbumInfoQuery(params.albumId), staleTime: 0 });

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
