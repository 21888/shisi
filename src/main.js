import('./studio.js').then(({ startStudio }) => startStudio()).catch((error) => {
  console.error('试穿室启动失败', error);
  document.querySelector('#loading').hidden = true;
  document.querySelector('.stage').setAttribute('aria-busy', 'false');
  const alert = document.querySelector('#error');
  alert.textContent = /webgl/i.test(error.message)
    ? '无法启动 3D 视窗。请启用浏览器硬件加速后刷新。'
    : '试穿室加载失败，请刷新页面重试。';
  alert.hidden = false;
});
