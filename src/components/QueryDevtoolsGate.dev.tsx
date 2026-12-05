import { ReactQueryDevtools } from "@tanstack/react-query-devtools";

export function QueryDevtoolsGate() {
  return <ReactQueryDevtools initialIsOpen={false} />;
}