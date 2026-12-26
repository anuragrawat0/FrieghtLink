import { useEffect } from "react";
import { gather } from "../../lib/gather";
import { connectSocket } from "../../lib/socket";

/** Joins one shipment's room. Reads on every join, then calls `onUpdate` once for the changes that arrive together. Both callbacks must keep their identity. */
export function useShipmentRoom(shipmentId: string, refresh: () => void, onUpdate: () => void = refresh) {
  useEffect(() => {
    const socket = connectSocket();
    const room = { shipmentId };
    const changed = gather(onUpdate);
    let active = true;
    let joined = false;

    function subscribe() {
      socket.timeout(5_000).emit("shipment:subscribe", room, (error: Error | null, ack?: { ok: boolean }) => {
        if (!active) return;
        joined = !error && ack?.ok === true;
        refresh();
      });
    }
    function onEvent(event: { shipmentId: string }) {
      if (joined && event.shipmentId === shipmentId.toLowerCase()) changed();
    }
    function onDisconnect() { joined = false; }

    socket.on("connect", subscribe).on("disconnect", onDisconnect).on("shipment:updated", onEvent).on("invoice:updated", onEvent);
    if (socket.connected) subscribe();

    return () => {
      active = false;
      // `onUpdate` may also refresh what stays on screen, so a change that is still waiting counts.
      changed.flush();
      socket.off("connect", subscribe).off("disconnect", onDisconnect).off("shipment:updated", onEvent).off("invoice:updated", onEvent);
      if (socket.connected) socket.emit("shipment:unsubscribe", room, () => {});
    };
  }, [shipmentId, refresh, onUpdate]);
}
