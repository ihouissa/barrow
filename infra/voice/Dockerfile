# Speech to words, on this server. whisper.cpp (MIT) with OpenAI's Whisper model (MIT). No graphics card needed.
FROM debian:bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends build-essential cmake curl ca-certificates
WORKDIR /src
ARG VERSION=v1.9.6
ARG SHA256=7ab15dc88022d2425ad94dcffd8abbf1b6d7018089b4e48d6b40780738e0b445
RUN curl -fsSL "https://github.com/ggml-org/whisper.cpp/archive/refs/tags/$VERSION.tar.gz" -o w.tgz && echo "$SHA256  w.tgz" | sha256sum -c && tar xzf w.tgz --strip-components=1
# One build for every x86 or ARM server: the fastest code the processor knows is chosen when it starts.
RUN cmake -B build -DCMAKE_BUILD_TYPE=Release -DGGML_NATIVE=OFF -DGGML_LLAMAFILE=ON -DGGML_BACKEND_DL=ON -DGGML_CPU_ALL_VARIANTS=ON -DBUILD_SHARED_LIBS=ON -DWHISPER_BUILD_TESTS=OFF \
 && cmake --build build -j 6 --target whisper-server whisper-cli
RUN mkdir /out && cp build/bin/whisper-server build/bin/whisper-cli /out/ && find build -name '*.so*' -exec cp -a {} /out/ \;

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates libgomp1 && rm -rf /var/lib/apt/lists/* && useradd -u 1000 barrow && mkdir /models && chown barrow /models
COPY --from=build /out/ /opt/voice/
ENV LD_LIBRARY_PATH=/opt/voice
COPY infra/voice/start.sh /start.sh
USER barrow
WORKDIR /opt/voice
HEALTHCHECK --interval=10s --timeout=5s --retries=6 --start-period=900s CMD curl -sf -o /dev/null http://127.0.0.1:8080/ && curl -sf -o /dev/null http://127.0.0.1:8081/
CMD ["bash", "/start.sh"]
