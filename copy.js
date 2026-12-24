// The Copy button beside the email address: copies it and says so for two seconds.
// Where the browser refuses the clipboard, it selects the address to be copied by hand.
(() => {
  const button = document.querySelector(".copy");
  const mail = document.querySelector(".mail");
  if (!button || !mail) return;
  const label = button.querySelector("[role=status]");
  const address = mail.textContent.trim();
  let timer = 0;

  button.hidden = false;
  button.addEventListener("click", async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(address);
      ok = true;
    } catch (e) {
      window.getSelection().selectAllChildren(mail);
      try { ok = document.execCommand("copy"); } catch (e2) { ok = false; }
    }
    label.textContent = ok ? "Copied" : "Selected";
    clearTimeout(timer);
    timer = setTimeout(() => { label.textContent = "Copy"; }, 2000);
  });
})();
