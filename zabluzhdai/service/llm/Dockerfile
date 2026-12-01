FROM ghcr.io/ggml-org/llama.cpp:server@sha256:01f079003282151449ae212b690633a1493c892d1828e69f5cf6adbb4e76e2ef

COPY models/gemma-3-270m-it-qat-Q4_0.gguf /models/model.gguf

ENV NODE_ENV=production
EXPOSE 8080

CMD ["-m", "/models/model.gguf", \
     "--host", "0.0.0.0", \
     "--port", "8080", \
     "--ctx-size", "4096", \
     "--threads", "4", \
     "--no-webui", \
     "--jinja"]
