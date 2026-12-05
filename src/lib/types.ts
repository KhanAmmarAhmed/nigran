export type Command =
  | { kind: "message"; text: string }
  | { kind: "lock"; on: boolean }
  | { kind: "link"; url: string }
  | { kind: "quality"; level: "low" | "high" };

export type Student = {
  id: string;
  name: string;
  stream: MediaStream | null;
  sharing: boolean;
  hidden: boolean;
  locked: boolean;
  rtcFailed?: boolean;
  surface?: "monitor" | "window" | "browser";
};

export type LogEntry = { id: number; time: string; text: string };

export type Classroom = {
  code: string;
  students: Student[];
  log: LogEntry[];
  command: (ids: string[], command: Command) => void;
  remove: (id: string) => void;
};
