import './style.css';
import { mountApp } from './ui/app';
import { reloadToNew, watchForUpdate } from './update';

mountApp(document.getElementById('app')!);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
}

// Yeni sürüm varsa ekranın üstünde uyarı ve "Yenisini yükle" düğmesi gösterilir.
// Takip çalışırken gösterilmez; durdurulunca görünür.
watchForUpdate(version => {
  const bar = document.createElement('div');
  bar.className = 'update';
  bar.setAttribute('role', 'status');
  bar.innerHTML = '<span></span><button class="primary" type="button">Yenisini yükle</button>';
  bar.querySelector('span')!.textContent = `Yeni sürüm var (s. ${version}).`;
  bar.querySelector('button')!.onclick = () => void reloadToNew();
  document.body.append(bar);
});
