import { Arena } from "./arena/Arena";
import { RoomScreen } from "./rooms/RoomScreen";

export function App() {
  return (
    <RoomScreen>
      {(props) => <Arena {...props} />}
    </RoomScreen>
  );
}
