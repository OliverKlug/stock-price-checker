'use strict';

const crypto = require('crypto');

const PRICE_URL = 'https://stock-price-checker-proxy.freecodecamp.rocks/v1/stock/';
const likesByStock = new Map();

function anonymize(ip) {
  return crypto.createHash('sha256').update(String(ip)).digest('hex');
}

function likesFor(symbol) {
  let ips = likesByStock.get(symbol);
  if (!ips) {
    ips = new Set();
    likesByStock.set(symbol, ips);
  }
  return ips;
}

async function quote(symbol) {
  const response = await fetch(PRICE_URL + encodeURIComponent(symbol) + '/quote');
  if (!response.ok) {
    throw new Error('quote failed: ' + response.status);
  }
  const body = await response.json();
  if (typeof body.latestPrice !== 'number' || typeof body.symbol !== 'string') {
    throw new Error('quote missing price');
  }
  return { stock: body.symbol, price: body.latestPrice };
}

module.exports = function (app) {
  app.route('/api/stock-prices').get(async function (req, res) {
    const raw = req.query.stock;
    const symbols = (Array.isArray(raw) ? raw : [raw]).filter(function (symbol) {
      return typeof symbol === 'string' && symbol.length > 0;
    });
    if (symbols.length < 1 || symbols.length > 2) {
      res.status(400).json({ error: 'pass one or two stock symbols' });
      return;
    }

    const liked = req.query.like === 'true' || req.query.like === true;
    const ip = anonymize(req.ip);
    let quotes;
    try {
      quotes = [];
      for (const symbol of symbols) {
        const row = await quote(symbol);
        const ips = likesFor(row.stock);
        if (liked) ips.add(ip);
        quotes.push({ stock: row.stock, price: row.price, likes: ips.size });
      }
    } catch (err) {
      res.status(502).json({ error: 'stock lookup failed' });
      return;
    }

    if (quotes.length === 1) {
      res.json({ stockData: quotes[0] });
      return;
    }

    const left = quotes[0];
    const right = quotes[1];
    res.json({
      stockData: [
        { stock: left.stock, price: left.price, rel_likes: left.likes - right.likes },
        { stock: right.stock, price: right.price, rel_likes: right.likes - left.likes }
      ]
    });
  });
};
