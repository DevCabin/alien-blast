// The ?quest=1 launch URL is not sufficient by itself. Meta documents the
// Digital Goods API as the signal that the page is running inside the installed
// PWA, rather than in a normal browser tab. Never call the billing API here.
export function shouldAutoEnterQuest({ href, isSecureContext, hasDigitalGoodsService } = {}) {
  if (!isSecureContext || !hasDigitalGoodsService || typeof href !== 'string') return false;
  try {
    const url = new URL(href);
    return url.protocol === 'https:' && url.searchParams.get('quest') === '1';
  } catch {
    return false;
  }
}
