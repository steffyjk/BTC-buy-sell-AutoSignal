import { handleMarketRequest } from '../server/marketData.js';

export default function handler(req, res) {
  return handleMarketRequest(req, res);
}
