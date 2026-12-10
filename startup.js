'use strict';
// Show the actual matching first frame before video decoding starts.
function showPoster(w) {
  const p=LT.poster(w);
  const background=p ? `url("${p}")` : 'none';
  document.documentElement.style.backgroundImage=background;
  const layer=document.getElementById('poster');
  if(layer)layer.style.backgroundImage=background;
}
showPoster(LT.wallpaper());
