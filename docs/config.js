// 資料回傳端點：Google Apps Script 網頁應用程式（擁有者 冉云豪 的 Google 帳號，資料寫入「第 9 組卡片分類實驗」試算表）
window.CARDSORT_CONFIG = { apiUrl: 'https://script.google.com/macros/s/AKfycbzhOjiVf3KNQomDzOKgm5ZnLmZ_UgSZj7g27ph-U_2xrtUMUdjjwKCTpDqxRpe2DZ-i/exec' };
// 在本機（localhost／127.0.0.1）開啟時改用本機模擬後端 tools/mock_server.py 的 /api，避免測試資料寫進正式試算表。
if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) window.CARDSORT_CONFIG.apiUrl = location.origin + '/api';
