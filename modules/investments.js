import {
  normalizeCryptoCash, normalizeCryptoInvestments, normalizeStockCash, normalizeStockInvestments
} from "/modules/data-validation.js";

export function createInvestments({
  S, $, esc, fmt, num, uid, sold, cpOf, pxOf, save,
  renderCharts, renderTot, renderSav, getSupabase
}) {
  let busy = false;
  let statusMessage = "";
  let lastRequestAt = 0;

  function bucharestDate(milliseconds) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit", day: "2-digit"
    }).format(milliseconds);
  }

  function bucharestHour(milliseconds) {
    return parseInt(new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Bucharest", hour: "2-digit", hourCycle: "h23"
    }).format(milliseconds), 10);
  }

  function atSevenPm(dateString) {
    const [year, month, day] = dateString.split("-").map(Number);
    let timestamp = Date.UTC(year, month - 1, day, 17);
    timestamp += (19 - bucharestHour(timestamp)) * 3600000;
    return timestamp;
  }

  function lastSevenPm(now) {
    let timestamp = atSevenPm(bucharestDate(now));
    if (timestamp > now) {
      const [year, month, day] = bucharestDate(now).split("-").map(Number);
      timestamp = atSevenPm(new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10));
    }
    return timestamp;
  }

  function showStatus() {
    const metadata = S.fxMeta || {};
    const status = $("fx-st");
    status.textContent = statusMessage || (metadata.rateTs
      ? "Curs de piață din " + new Intl.DateTimeFormat("ro-RO", {
        timeZone: "Europe/Bucharest", day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit"
      }).format(metadata.rateTs)
      : (metadata.manual ? "Cursuri introduse manual." : ""));
  }

  async function updatePrices(force) {
    if (busy) return;
    if (!force && S.fxMeta && S.fx.EUR > 0 && S.fx.USD > 0
      && (S.fxMeta.checked || 0) >= lastSevenPm(Date.now())) {
      showStatus();
      return;
    }
    busy = true;
    lastRequestAt = Date.now();
    statusMessage = "Se conectează la Twelve Data…";
    showStatus();
    try {
      const crypto = [...new Set(S.cry.filter(item => item.coin && !sold(item))
        .map(item => String(item.coin).trim().toUpperCase()).filter(Boolean))];
      const stocks = [...new Set(S.stk.filter(item => item.sym && !sold(item))
        .map(item => String(item.sym).trim().toUpperCase()).filter(Boolean))];
      const query = new URLSearchParams({ crypto: crypto.join(","), stocks: stocks.join(",") });
      const client = getSupabase();
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError || !sessionData.session) throw Object.assign(new Error(), { code: "unauthorized" });
      const response = await fetch("/api/market-data?" + query.toString(), {
        headers: { Authorization: "Bearer " + sessionData.session.access_token }
      });
      const data = await response.json();
      if (data.error === "twelve_data_key_missing") throw Object.assign(new Error(), { code: "key_missing" });
      if (!response.ok) throw Object.assign(new Error(), { code: data.error || "provider_unavailable" });
      const eur = data.fx && data.fx["EUR/RON"];
      const usd = data.fx && data.fx["USD/RON"];
      if (!(eur && eur.rate > 0 && usd && usd.rate > 0)) throw Object.assign(new Error(), { code: "rates_missing" });
      S.fx = { EUR: eur.rate, USD: usd.rate };
      S.fxMeta = {
        checked: Date.now(),
        rateTs: Math.min(eur.timestamp || 0, usd.timestamp || 0) * 1000 || Date.now()
      };
      $("fx-eur").value = S.fx.EUR;
      $("fx-usd").value = S.fx.USD;
      const cryptoPrices = new Map((S.cpx || []).map(price => [price.sym, price]));
      Object.entries(data.prices.crypto || {}).forEach(([symbol, row]) => {
        cryptoPrices.set(symbol, { sym: symbol, p: row.price, ts: (row.timestamp || 0) * 1000 || Date.now() });
      });
      S.cpx = [...cryptoPrices.values()];
      const ethereumPrice = S.cpx.find(price => price.sym === "ETH");
      if (ethereumPrice) S.eth = { usd: ethereumPrice.p, ts: ethereumPrice.ts };
      const stockPrices = new Map((S.px || []).map(price => [price.sym, price]));
      Object.entries(data.prices.stocks || {}).forEach(([symbol, row]) => {
        stockPrices.set(symbol, { sym: symbol, p: row.price, ts: (row.timestamp || 0) * 1000 || Date.now() });
      });
      S.px = [...stockPrices.values()];
      const unavailable = [...Object.keys(data.errors.crypto || {}), ...Object.keys(data.errors.stocks || {})];
      recalculateCrypto();
      statusMessage = unavailable.length ? "Twelve Data nu a găsit preț pentru: " + unavailable.join(", ") : "";
      save();
      renderTot();
      renderSav();
      renderInvestments();
    } catch (error) {
      const code = error && error.code;
      statusMessage = code === "key_missing"
        ? "Twelve Data nu este configurat în Vercel (lipsește cheia API)."
        : code === "unauthorized"
          ? "Sesiunea a expirat. Conectează-te din nou pentru actualizarea cursurilor."
          : code === "rate_limited"
            ? "Limita API Twelve Data a fost atinsă; încearcă mai târziu."
            : "Nu am putut citi cursurile Twelve Data; verifică cheia API și planul contului.";
      showStatus();
    } finally {
      busy = false;
    }
  }

  function recalculateCrypto() {
    if (!(S.eth && S.eth.usd > 0)) return;
    S.sav.forEach(item => {
      if (item.id !== "rx" || !(parseFloat(item.qty) > 0)) return;
      const usd = parseFloat(S.fx.USD) || 0;
      const eur = parseFloat(S.fx.EUR) || 0;
      const rate = item.cur === "USD" ? 1
        : item.cur === "RON" ? usd
          : item.cur === "EUR" ? (usd && eur ? usd / eur : 0) : 0;
      if (rate > 0) item.val = Math.round(item.qty * S.eth.usd * rate * 100) / 100;
    });
  }

  function numberInput(id, field, value, step) {
    return `<input class="nin" type="number" step="${step}" min="0" inputmode="decimal" value="${value || ""}" data-id="${id}" data-f="${field}">`;
  }

  function textInput(id, field, value) {
    return `<input class="nin" value="${esc(value || "")}" data-id="${id}" data-f="${field}">`;
  }

  function currencySelect(id, field, value) {
    return `<select class="nin" data-id="${id}" data-f="${field}">${["RON", "EUR", "USD"].map(currency => `<option${currency === value ? " selected" : ""}>${currency}</option>`).join("")}</select>`;
  }

  function deleteButton(id) {
    return `<button class="dl" data-id="${id}" title="Șterge">×</button>`;
  }

  function currentValue(value, currency, investment) {
    const className = value > 0 && !sold(investment) ? (value >= num(investment.buy) ? " pos" : " neg") : "";
    return `<td class="n${className}">${value > 0 ? fmt(value, currency) : "–"}${sold(investment) ? '<div class="mut">nu intră în total</div>' : ""}</td>`;
  }

  function profit(investment, currency) {
    if (!sold(investment)) return '<td class="n">–</td>';
    const value = Math.round((num(investment.sell) - num(investment.buy) + num(investment.div)) * 100) / 100;
    return `<td class="n ${value >= 0 ? "pos" : "neg"}">${fmt(value, currency)}</td>`;
  }

  function renderInvestments() {
    $("cry").innerHTML = S.cry.length
      ? `<table><tr><th>Platformă</th><th>Cantitate</th><th>Simbol</th><th>Cost de achiziție (USD)</th><th class="n">Valoare la zi (USD)</th><th>Încasat la vânzare (USD)</th><th>Dividende / venituri (USD)</th><th class="n">Profit / pierdere (USD)</th><th></th></tr>${S.cry.map(item => `<tr><td>${textInput(item.id, "plat", item.plat)}</td><td>${numberInput(item.id, "qty", item.qty, "0.0001")}</td><td>${textInput(item.id, "coin", item.coin)}</td><td>${numberInput(item.id, "buy", item.buy, "0.01")}</td>${currentValue(num(item.qty) * cpOf(item.coin), "USD", item)}<td>${numberInput(item.id, "sell", item.sell, "0.01")}</td><td>${numberInput(item.id, "div", item.div, "0.01")}</td>${profit(item, "USD")}<td>${deleteButton(item.id)}</td></tr>`).join("")}</table><div class="mut" style="margin-top:6px">${(S.cpx && S.cpx.length) ? "Prețuri: " + S.cpx.map(price => esc(price.sym) + " " + fmt(price.p, "USD")).join(" · ") : "Prețurile apar după actualizarea cursului."}</div>`
      : '<span class="mut">Nicio investiție crypto adăugată.</span>';
    $("cryF").innerHTML = S.cryF.length
      ? `<table><tr><th>Platformă</th><th>Sumă (USD)</th><th></th></tr>${S.cryF.map(item => `<tr><td>${textInput(item.id, "plat", item.plat)}</td><td>${numberInput(item.id, "amt", item.amt, "0.01")}</td><td>${deleteButton(item.id)}</td></tr>`).join("")}</table>`
      : '<span class="mut">Niciun rând.</span>';
    $("stk").innerHTML = S.stk.length
      ? `<table><tr><th>Platformă</th><th>Simbol</th><th>Nr. acțiuni</th><th>Valută</th><th>Cost de achiziție</th><th class="n">Valoare la zi</th><th>Încasat la vânzare</th><th>Dividende / venituri</th><th class="n">Profit / pierdere</th><th></th></tr>${S.stk.map(item => `<tr><td>${textInput(item.id, "plat", item.plat)}</td><td>${textInput(item.id, "sym", item.sym)}</td><td>${numberInput(item.id, "qty", item.qty, "0.0001")}</td><td>${currencySelect(item.id, "cur", item.cur)}</td><td>${numberInput(item.id, "buy", item.buy, "0.01")}</td>${currentValue(num(item.qty) * pxOf(item.sym), item.cur, item)}<td>${numberInput(item.id, "sell", item.sell, "0.01")}</td><td>${numberInput(item.id, "div", item.div, "0.01")}</td>${profit(item, item.cur)}<td>${deleteButton(item.id)}</td></tr>`).join("")}</table>${S.px && S.px.length ? '<div class="mut" style="margin-top:6px">' + S.px.map(price => esc(price.sym) + " " + fmt(price.p, "").trim()).join(" · ") + "</div>" : ""}`
      : '<span class="mut">Nicio investiție în acțiuni adăugată.</span>';
    $("stkF").innerHTML = S.stkF.length
      ? `<table><tr><th>Platformă</th><th>Valută</th><th>Sumă</th><th></th></tr>${S.stkF.map(item => `<tr><td>${textInput(item.id, "plat", item.plat)}</td><td>${currencySelect(item.id, "cur", item.cur)}</td><td>${numberInput(item.id, "amt", item.amt, "0.01")}</td><td>${deleteButton(item.id)}</td></tr>`).join("")}</table>`
      : '<span class="mut">Niciun rând.</span>';
    renderCharts();
    renderTot();
  }

  function needsPrice() {
    return S.stk.some(item => item.sym && !sold(item) && !pxOf(item.sym))
      || S.cry.some(item => item.coin && !sold(item) && !cpOf(item.coin));
  }

  function afterInvestmentChange() {
    renderInvestments();
    if (needsPrice() && Date.now() - lastRequestAt > 20000) updatePrices(true);
  }

  function bindInvestmentList(element, getItems, normalizeList, messageId) {
    element.onchange = event => {
      const input = event.target.closest("[data-f]");
      if (!input) return;
      const item = getItems().find(entry => entry.id === input.dataset.id);
      if (!item) return;
      const field = input.dataset.f;
      const previous = item[field];
      item[field] = input.type === "number"
        ? (parseFloat(input.value) || 0)
        : ((field === "sym" || field === "coin") ? input.value.trim().toUpperCase() : input.value);
      try {
        const normalized = normalizeList(getItems());
        getItems().splice(0, getItems().length, ...normalized);
      } catch (error) {
        item[field] = previous;
        input.value = previous ?? "";
        $(messageId).textContent = error.message;
        return;
      }
      $(messageId).textContent = "";
      save();
      afterInvestmentChange();
    };
    element.onclick = event => {
      const button = event.target.closest("button.dl");
      if (!button) return;
      if (button.dataset.arm) {
        const items = getItems();
        const index = items.findIndex(item => item.id === button.dataset.id);
        if (index >= 0) items.splice(index, 1);
        save();
        renderInvestments();
        return;
      }
      button.dataset.arm = "1";
      button.textContent = "Sigur?";
      button.style.fontSize = "13px";
      setTimeout(() => {
        if (button.isConnected) {
          delete button.dataset.arm;
          button.textContent = "×";
          button.style.fontSize = "";
        }
      }, 3000);
    };
  }

  bindInvestmentList($("cry"), () => S.cry, normalizeCryptoInvestments, "cr-msg");
  bindInvestmentList($("cryF"), () => S.cryF, normalizeCryptoCash, "cf-msg");
  bindInvestmentList($("stk"), () => S.stk, normalizeStockInvestments, "st-msg");
  bindInvestmentList($("stkF"), () => S.stkF, normalizeStockCash, "sf-msg");

  const clearFields = ids => ids.forEach(id => { $(id).value = ""; });
  $("fx-now").onclick = () => updatePrices(true);
  $("cr-add").onclick = () => {
    if (!$("cr-coin").value.trim()) return;
    let investments;
    try { investments = normalizeCryptoInvestments([...S.cry, {
      id: uid(), plat: $("cr-plat").value.trim(), qty: num($("cr-qty").value),
      coin: $("cr-coin").value.trim().toUpperCase(), buy: num($("cr-buy").value), sell: 0
    }]); } catch (error) { $("cr-msg").textContent = error.message; return; }
    S.cry = investments;
    $("cr-msg").textContent = "";
    clearFields(["cr-plat", "cr-qty", "cr-coin", "cr-buy"]);
    save();
    afterInvestmentChange();
  };
  $("cf-add").onclick = () => {
    try { S.cryF = normalizeCryptoCash([...S.cryF, { id: uid(), plat: $("cf-plat").value.trim(), amt: num($("cf-amt").value) }]); }
    catch (error) { $("cf-msg").textContent = error.message; return; }
    $("cf-msg").textContent = "";
    clearFields(["cf-plat", "cf-amt"]);
    save();
    renderInvestments();
  };
  $("st-add").onclick = () => {
    const symbol = $("st-sym").value.trim().toUpperCase();
    if (!symbol) return;
    let investments;
    try { investments = normalizeStockInvestments([...S.stk, {
      id: uid(), plat: $("st-plat").value.trim(), sym: symbol, qty: num($("st-qty").value),
      cur: $("st-cur").value, buy: num($("st-buy").value), sell: 0
    }]); } catch (error) { $("st-msg").textContent = error.message; return; }
    S.stk = investments;
    $("st-msg").textContent = "";
    clearFields(["st-plat", "st-sym", "st-qty", "st-buy"]);
    save();
    afterInvestmentChange();
  };
  $("sf-add").onclick = () => {
    try { S.stkF = normalizeStockCash([...S.stkF, { id: uid(), plat: $("sf-plat").value.trim(), cur: $("sf-cur").value, amt: num($("sf-amt").value) }]); }
    catch (error) { $("sf-msg").textContent = error.message; return; }
    $("sf-msg").textContent = "";
    clearFields(["sf-plat", "sf-amt"]);
    save();
    renderInvestments();
  };

  return {
    fxUpdate: updatePrices,
    showFxSt: showStatus,
    recalcCrypto: recalculateCrypto,
    renderInv: renderInvestments,
    afterInv: afterInvestmentChange
  };
}
