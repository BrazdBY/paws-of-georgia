/* The public partners page: who provides what, and how a coupon works. */
const itemsOf = partnerId =>
  needs.filter(n => n.providers.some(p => p.partner === partnerId));
const agreedPrice = (n, partnerId) => n.providers.find(p => p.partner === partnerId).price;
const gelAmount = tetri => (tetri % 100 ? (tetri / 100).toFixed(2) : String(tetri / 100));
const kindLabel = { product: msg('Product'), service: msg('Service') };
function renderPartners() {
  q('#partner-list').innerHTML = partners
    .map(p => {
      const items = itemsOf(p.id);
      return (
        '<article class="report-card partner"><h3 translate="no">' +
        esc(p.name) +
        '</h3><p><b>' +
        esc(tr(p.type)) +
        '</b> · ' +
        esc(tr(p.desc)) +
        '</p><h4>' +
        esc(tr('Locations')) +
        '</h4><ul>' +
        p.locations.map(l => '<li>' + esc(tr(l.city)) + '</li>').join('') +
        '</ul><h4>' +
        esc(tr('Provides')) +
        '</h4><ul>' +
        items
          .map(
            n =>
              '<li>' +
              esc(tr(n.name)) +
              ' · ' +
              esc(tr(kindLabel[n.kind])) +
              ' · <b>' +
              esc(tr('{price} GEL', { price: gelAmount(agreedPrice(n, p.id)) })) +
              '</b></li>',
          )
          .join('') +
        '</ul></article>'
      );
    })
    .join('');
}
