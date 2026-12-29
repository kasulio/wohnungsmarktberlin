import {
  ensureMapPreview,
  mapPreviewImagePath,
} from "~/server/updateMapPreview";

export default defineEventHandler(async (e) => {
  await ensureMapPreview();
  const content = Bun.file(mapPreviewImagePath);
  setResponseHeaders(e, {
    "Cache-Control": "public, max-age=14400, s-maxage=14400",
    "Content-Type": "image/png",
  });
  return content.stream();
});
