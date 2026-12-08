import { ROOMS_PATH, type CreateRoomResponse, type JoinRoomRequest } from "@mordokan/shared";
import { readSession, sessionHeaders, TOKEN_PATTERN } from "./session-credentials.js";

function roomNotFound() {
  return new Response("Room not found", { status: 404 });
}

type RoomActionContext = {
  request: Request;
  room: ReturnType<Env["ROOMS"]["get"]>;
  roomId: string;
  url: URL;
};

const roomActions: Record<string, {
  method: "GET" | "POST";
  handle(context: RoomActionContext): Promise<Response>;
}> = {
  leave: {
    method: "POST",
    async handle({ request, room, roomId, url }) {
      const token = readSession(request);
      if (token) await room.leaveRoom(token);
      return new Response(null, { status: 204, headers: sessionHeaders(url, roomId, "") });
    },
  },
  session: {
    method: "GET",
    async handle({ request, room }) {
      const token = readSession(request);
      const session = token ? await room.sessionInfo(token) : null;
      return new Response(null, {
        status: session ? 204 : 401,
        headers: session
          ? { "Cache-Control": "no-store", "X-Room-Connection": session.connectionId ?? "none" }
          : { "Cache-Control": "no-store" },
      });
    },
  },
  join: {
    method: "POST",
    async handle({ request, room, roomId, url }) {
      const body = await request.json<JoinRoomRequest>().catch(() => null);
      if (typeof body?.inviteToken !== "string" || !TOKEN_PATTERN.test(body.inviteToken)) {
        return roomNotFound();
      }

      const result = await room.joinRoom(body.inviteToken, readSession(request));
      if (result.kind === "invalid") return roomNotFound();
      if (result.kind === "full") return new Response("Room is full", { status: 409 });
      return new Response(null, { status: 204, headers: sessionHeaders(url, roomId, result.sessionToken) });
    },
  },
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) {
      return new Response("Forbidden", { status: 403 });
    }

    if (url.pathname === ROOMS_PATH && request.method === "POST") {
      const id = env.ROOMS.newUniqueId();
      const roomId = id.toString();
      const { inviteToken, sessionToken } = await env.ROOMS.get(id).createRoom();
      const room: CreateRoomResponse = {
        roomId,
        invitePath: `/?room=${roomId}#invite=${inviteToken}`,
      };
      return Response.json(room, {
        status: 201,
        headers: sessionHeaders(url, roomId, sessionToken),
      });
    }

    const roomPrefix = ROOMS_PATH + "/";
    if (!url.pathname.startsWith(roomPrefix)) return roomNotFound();

    const [roomId, action, extra] = url.pathname.slice(roomPrefix.length).split("/");
    if (!TOKEN_PATTERN.test(roomId) || extra !== undefined) {
      return roomNotFound();
    }

    let id: DurableObjectId;
    try {
      id = env.ROOMS.idFromString(roomId);
    } catch {
      return roomNotFound();
    }

    const room = env.ROOMS.get(id);
    if (action !== undefined) {
      const route = Object.hasOwn(roomActions, action) ? roomActions[action] : undefined;
      if (!route) return roomNotFound();
      if (request.method !== route.method) {
        return new Response("Method not allowed", { status: 405, headers: { Allow: route.method } });
      }
      return route.handle({ request, room, roomId, url });
    }

    if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket required", { status: 426 });
    }

    return room.fetch(request);
  },
} satisfies ExportedHandler<Env>;
