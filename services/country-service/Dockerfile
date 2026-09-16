# Multi-stage Dockerfile for country-service
FROM golang:1.21-alpine AS builder

WORKDIR /app

# Copy source code and Go workspace/module files
COPY . .

# Build statically compiled binary
RUN if [ -d "./cmd/api" ]; then \
        CGO_ENABLED=0 GOOS=linux go build -ldflags="-w -s" -o /app/country-service ./cmd/api/main.go; \
    else \
        CGO_ENABLED=0 GOOS=linux go build -ldflags="-w -s" -o /app/country-service ./services/country-service/cmd/api/main.go; \
    fi

# Final minimal production image
FROM alpine:3.19

RUN apk --no-cache add ca-certificates wget

WORKDIR /app

COPY --from=builder /app/country-service /app/country-service
COPY --from=builder /app/migrations ./migrations

EXPOSE 8082

CMD ["/app/country-service"]
