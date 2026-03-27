FROM oven/bun:latest

RUN mkdir /app

WORKDIR /app

COPY . /app
RUN bun install && bun run build

CMD ["bun", "run", "prod"]