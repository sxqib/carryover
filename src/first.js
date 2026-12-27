/* Someone who is signed in should not see the sample flash by first. */
if (/(^|; )in=1/.test(document.cookie)) { const d = new Date(); window.START = { today: Plan.day(d.getFullYear(), d.getMonth(), d.getDate()), usual: [0], off: [], blocked: [], missed: [], cap: 1, items: [] }; }
