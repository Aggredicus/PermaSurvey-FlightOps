/// <reference types="vite/client" />
interface Window {
  FlightOpsDevice?: {
    save(name: string, content: string): void;
    hasBench(): boolean;
    bench(surveyId: string): void;
  };
}
