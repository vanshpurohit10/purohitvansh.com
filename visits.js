// Counts a visit to this site: which page was opened and where the visitor came from. No cookies and no names.
// The counter (the Cloudflare Worker "sparky-waitlist") adds the city and phone or computer, never keeps the
// address, and emails Vansh the day's numbers every morning. Used by both pages.
//
// Vansh's own phone and computer: opening https://purohitvansh.com/?me once stops counting that browser,
// ?count starts it again. That choice is the only thing this ever stores, and only in that browser.
(() => {
  const COUNTER = "https://sparky-waitlist.purohitvansh-chat-worker.workers.dev/visit";
  const query = new URLSearchParams(location.search);
  let mine = false;
  try {
    if (query.has("me")) localStorage.setItem("not-counted", "1");
    if (query.has("count")) localStorage.removeItem("not-counted");
    mine = localStorage.getItem("not-counted") === "1";
  } catch (e) { /* storage is switched off in this browser */ }
  if (query.has("me")) alert(mine ? "Done: visits from this browser are not counted any more." : "This browser does not keep the choice, so its visits are still counted.");
  if (query.has("count")) alert("Visits from this browser are counted again.");
  if (mine || navigator.webdriver) return;

  // counted once the page has been in sight for a second, so a page only loaded ahead or passed over is not
  let timer = 0;
  const look = () => {
    clearTimeout(timer);
    if (document.visibilityState !== "visible") return;
    timer = setTimeout(() => {
      document.removeEventListener("visibilitychange", look);
      navigator.sendBeacon(COUNTER, JSON.stringify({ page: location.pathname, from: document.referrer, ref: query.get("ref") || query.get("utm_source") || "" }));
    }, 1000);
  };
  document.addEventListener("visibilitychange", look);
  look();
})();
