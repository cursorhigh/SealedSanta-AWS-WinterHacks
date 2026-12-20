import { createRoomHandler } from './handlers/createRoom';
import { drawHandler } from './handlers/draw';
import { dropMemberHandler } from './handlers/dropMember';
import { getAccountHandler } from './handlers/getAccount';
import { getResultHandler } from './handlers/getResult';
import { getRoomHandler } from './handlers/getRoom';
import { joinRoomHandler } from './handlers/joinRoom';
import { putKeysHandler } from './handlers/putKeys';
import { putPreferencesHandler } from './handlers/putPreferences';
import { recordUnlockHandler } from './handlers/recordUnlock';
import type { AppDeps, Handler } from './types';

export interface App {
  createRoom: Handler;
  joinRoom: Handler;
  getRoom: Handler;
  putKeys: Handler;
  putPreferences: Handler;
  draw: Handler;
  dropMember: Handler;
  getResult: Handler;
  getAccount: Handler;
  recordUnlock: Handler;
}

export function createApp(deps: AppDeps): App {
  return {
    createRoom: createRoomHandler(deps),
    joinRoom: joinRoomHandler(deps),
    getRoom: getRoomHandler(deps),
    putKeys: putKeysHandler(deps),
    putPreferences: putPreferencesHandler(deps),
    draw: drawHandler(deps),
    dropMember: dropMemberHandler(deps),
    getResult: getResultHandler(deps),
    getAccount: getAccountHandler(deps),
    recordUnlock: recordUnlockHandler(deps),
  };
}
