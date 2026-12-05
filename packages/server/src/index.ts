import { schema, t } from "@colyseus/schema";
import { defineRoom, defineServer, Room } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { FIGHT_ROOM, MAX_PLAYERS } from "@mordokan/shared";

const FightRoomState = schema({
  playerCount: t.uint8(),
});

class FightRoom extends Room<{ state: InstanceType<typeof FightRoomState> }> {
  maxClients = MAX_PLAYERS;
  state = new FightRoomState({ playerCount: 0 });

  async onCreate() {
    await this.setPrivate(true);
  }

  onJoin() {
    this.state.playerCount += 1;
  }

  onLeave() {
    this.state.playerCount -= 1;
  }
}

const server = defineServer({
  transport: new WebSocketTransport(),
  rooms: {
    [FIGHT_ROOM]: defineRoom(FightRoom),
  },
});

await server.listen(Number(process.env.PORT ?? 2567));
