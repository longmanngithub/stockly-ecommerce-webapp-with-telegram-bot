FROM golang:1.24-alpine AS builder
WORKDIR /app
COPY go.mod go.sum* ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -trimpath -o /inventory-api ./cmd/api

FROM alpine:3.21
RUN apk add --no-cache ca-certificates wget \
  && addgroup -S stockly \
  && adduser -S -G stockly stockly
WORKDIR /app
COPY --from=builder /inventory-api /app/inventory-api
RUN chown -R stockly:stockly /app
USER stockly
EXPOSE 8080
CMD ["/app/inventory-api"]
