import { Arena } from "./arena/Arena";
import { RoomScreen } from "./rooms/RoomScreen";

export function App() {
  return (
    <RoomScreen>
      <Arena />
    </RoomScreen>
  );
}
