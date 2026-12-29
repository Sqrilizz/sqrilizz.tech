function printImage(url, height = 96, width = null) {
  if (!/^https?:\/\//.test(String(url))) return Promise.resolve(false);

  return fetch(url)
    .then((response) => response.blob())
    .then((blob) => {
      if (!blob.type.startsWith("image/")) return false;
      if (blob.size > 8192 && navigator.userAgent.includes("Firefox")) {
        return false;
      }

      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = reader.result;
          const image = new Image();

          image.onload = () => {
            const finalHeight = height || image.naturalHeight;
            const finalWidth =
              width || (finalHeight * image.naturalWidth) / image.naturalHeight;

            console.log(
              "%c ",
              [
                "display:inline-block",
                "font-size:0",
                "line-height:0",
                "color:transparent",
                `padding:${finalHeight / 2}px ${finalWidth / 2}px`,
                `background:url("${dataUrl}") no-repeat`,
                "background-size:contain",
              ].join(";"),
            );
            resolve(true);
          };

          image.onerror = () => resolve(false);
          image.src = dataUrl;
        };
        reader.readAsDataURL(blob);
      });
    })
    .catch(() => false);
}

export function printConsoleGreeting() {
  if (typeof window === "undefined" || window.__sqrilizzConsole) return;
  window.__sqrilizzConsole = true;

  window.sqrilizz = Object.freeze({
    github: "https://github.com/Sqrilizz",
    telegram: "https://t.me/sqrilizz",
    email: "sqrilizzy@pm.me",
    source: "https://github.com/Sqrilizz/sqrilizz.tech",
    load: (url, height = 100, width = null) => printImage(url, height, width),
  });

  printImage(`${window.location.origin}/console.webp`, 260).then(() => {
    console.log(
      "%c sqrilizz %c developer in tallinn · github.com/Sqrilizz ",
      "background:#10b981;color:#09090b;font-weight:700;padding:3px 7px;border-radius:4px 0 0 4px",
      "background:#18181b;color:#a1a1aa;padding:3px 7px;border-radius:0 4px 4px 0",
    );
  });
}
