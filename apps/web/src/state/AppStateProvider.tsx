import {
  createContext,
  useContext,
  useReducer,
  type Dispatch,
  type ReactNode,
} from "react";
import {
  appReducer,
  createInitialState,
  type AppAction,
  type AppState,
} from "./app-state.ts";
import { derive, type DerivedView } from "./derive.ts";

const StateContext = createContext<AppState | null>(null);
const DispatchContext = createContext<Dispatch<AppAction> | null>(null);

type Props = {
  children: ReactNode;
  /** Lets tests start from a prepared state. */
  initialState?: AppState;
};

export function AppStateProvider({ children, initialState }: Props) {
  const [state, dispatch] = useReducer(
    appReducer,
    initialState,
    (given) => given ?? createInitialState(),
  );
  return (
    <StateContext value={state}>
      <DispatchContext value={dispatch}>{children}</DispatchContext>
    </StateContext>
  );
}

function required<T>(value: T | null, hook: string): T {
  if (value === null) throw new Error(`${hook} needs an AppStateProvider.`);
  return value;
}

export function useAppState(): AppState {
  return required(useContext(StateContext), "useAppState");
}

export function useAppDispatch(): Dispatch<AppAction> {
  return required(useContext(DispatchContext), "useAppDispatch");
}

/** The solved view of the current state; solves on every call, by design. */
export function useDerived(): DerivedView {
  return derive(useAppState());
}
