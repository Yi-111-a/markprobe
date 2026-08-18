FROM node:22-bookworm-slim
WORKDIR /app
COPY . .
ENV MARKPROBE_HOST=0.0.0.0 MARKPROBE_PORT=3210
EXPOSE 3210
CMD ["node", "--no-warnings", "--experimental-strip-types", "apps/portable/server.ts"]
