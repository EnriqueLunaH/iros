let collection;

export function collectCheckoutMetadata() {
  if (collection) return collection;
  const id = crypto.randomUUID().replaceAll('-', '');
  const params = document.createElement('script');
  params.type = 'application/json';
  params.setAttribute('fncls', 'fnparams-dede7cc5-15fd-4c75-a9f4-36c430ee3a99');
  params.textContent = JSON.stringify({ f: id, s: 'IROS_CHECKOUT', sandbox: true });
  const script = document.createElement('script');
  script.src = 'https://c.paypal.com/da/r/fb.js';
  collection = new Promise((resolve, reject) => {
    const timer = setTimeout(fail, 8000);
    function fail() {
      clearTimeout(timer);
      script.remove();
      params.remove();
      collection = undefined;
      reject(new Error('PayPal device data unavailable'));
    }
    script.addEventListener('load', () => { clearTimeout(timer); resolve(id); }, { once: true });
    script.addEventListener('error', fail, { once: true });
    document.head.append(params, script);
  });
  return collection;
}
