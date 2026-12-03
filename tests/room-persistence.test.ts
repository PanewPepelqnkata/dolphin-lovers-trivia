import { describe, expect, it } from 'vitest';
import { MemoryDatabaseAdapter } from '../apps/server/src/adapters/memory/memoryDb.js';
import { GameServerManager } from '../apps/server/src/game/gameServerManager.js';

describe('Private room persistence', () => {
  it('restores lobbies from the database after a restart', async () => {
    const db = new MemoryDatabaseAdapter();
    await db.init();

    const room = {
      roomCode: 'ABC123',
      hostUserId: 'user-1',
      mode: 'quick' as const,
      maxPlayers: 3,
      botDifficulty: 'easy' as const,
      createdAt: Date.now(),
      emptySince: null,
      slots: [
        {
          playerId: 'p_user-1',
          userId: 'user-1',
          displayName: 'Владетел',
          isBot: false,
          ready: false,
          characterId: 'tsar_kaloyan',
          outfitId: 'royal_crimson',
          bannerId: 'lion_standard',
          shieldId: 'heater_gold',
        },
      ],
    };
    await db.setGameConfig('active_rooms_v1', [room]);

    const manager = new GameServerManager(db);
    expect(manager.getActiveRoomsCount()).toBe(0);
    await manager.restoreRooms();
    expect(manager.getActiveRoomsCount()).toBe(1);
  });
});