import dotenv from "dotenv";
import express from "express";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, Modality, type LiveServerMessage } from "@google/genai";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const app = express();
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (request, socket, head) => {
  try {
    const reqUrl = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    if (reqUrl.pathname === "/api/live-translate") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
  } catch {
    socket.destroy();
  }
});

wss.on("connection", (clientWs, request) => {
  if (!process.env.GEMINI_API_KEY) {
    clientWs.send(
      JSON.stringify({
        error: "GEMINI_API_KEY is not configured. Add it in Settings > Secrets.",
      })
    );
    clientWs.close();
    return;
  }

  let targetLang = "es";
  try {
    const reqUrl = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    const param = reqUrl.searchParams.get("targetLang")?.trim();
    if (param && /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/.test(param)) {
      targetLang = param;
    }
  } catch {
    targetLang = "es";
  }

  let closed = false;

  const sessionPromise = ai.live
    .connect({
      model: "gemini-3.5-live-translate-preview",
      config: {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        translationConfig: {
          targetLanguageCode: targetLang,
          echoTargetLanguage: false,
        },
      },
      callbacks: {
        onopen: () => {
          if (!closed && clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({
                status: "connected",
                targetLanguageCode: targetLang,
              })
            );
          }
        },
        onmessage: (message: LiveServerMessage) => {
          if (closed || clientWs.readyState !== WebSocket.OPEN) return;
          const content = message.serverContent;
          if (content?.inputTranscription?.text) {
            clientWs.send(
              JSON.stringify({ inputTranscript: content.inputTranscription.text })
            );
          }
          if (content?.outputTranscription?.text) {
            clientWs.send(
              JSON.stringify({ outputTranscript: content.outputTranscription.text })
            );
          }
          if (content?.turnComplete) {
            clientWs.send(JSON.stringify({ turnComplete: true }));
          }
          if (content?.interrupted) {
            clientWs.send(JSON.stringify({ interrupted: true }));
          }
          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
            }
          }
        },
        onerror: (err: unknown) => {
          if (closed || clientWs.readyState !== WebSocket.OPEN) return;
          const msg = err instanceof Error ? err.message : "Live translation connection error.";
          clientWs.send(JSON.stringify({ error: msg }));
        },
        onclose: () => {
          if (!closed && clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ status: "closed" }));
          }
        },
      },
    })
    .catch((err: unknown) => {
      if (!closed && clientWs.readyState === WebSocket.OPEN) {
        const msg = err instanceof Error ? err.message : "Failed to connect to Gemini Live translation.";
        clientWs.send(JSON.stringify({ error: msg }));
        clientWs.close();
      }
      return null;
    });

  clientWs.on("message", (raw) => {
    if (closed) return;
    let parsed: { audio?: string } | null = null;
    try {
      parsed = JSON.parse(raw.toString()) as { audio?: string };
    } catch {
      return;
    }
    if (!parsed?.audio) return;
    const audioBase64 = parsed.audio;
    void sessionPromise.then((session) => {
      if (!session || closed) return;
      try {
        session.sendRealtimeInput({
          audio: {
            data: audioBase64,
            mimeType: "audio/pcm;rate=16000",
          },
        });
      } catch {
        // Ignore transient send errors on closing socket
      }
    });
  });

  clientWs.on("close", () => {
    closed = true;
    void sessionPromise.then((session) => {
      if (!session) return;
      try {
        session.close();
      } catch {
        // Ignore already-closed session
      }
    });
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`LuminSky server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
