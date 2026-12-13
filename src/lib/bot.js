import {getJson, postJson} from './api';

// The paper bot's switches and latest report (/_m/bot, see market/src/bot.mjs).
export function getBot(opts) {
  return getJson('/_m/bot', opts);
}

export function setBotControl(control, token) {
  return postJson('/_m/bot/control', control, {token});
}
