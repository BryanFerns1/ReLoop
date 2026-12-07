# Alerting Rules for ReLoop Production

## Critical Alerts (page immediately)

| Alert | Condition | Severity | Runbook |
|-------|-----------|----------|---------|
| `APIHighErrorRate` | `rate(http_requests_total{status=~"5.."}[5m]) > 0.05` | Critical | Check `/ready`, logs, database connectivity |
| `APIDown` | `up{job="reloop-api"} == 0` | Critical | Check container status, Docker/ECS task health |
| `DatabaseUnavailable` | `up{job="postgres"} == 0` OR `db_pool_checked_out > db_pool_size * 0.9` | Critical | Check managed DB status, connection limits |
| `AIBudgetExhausted` | `ai_daily_budget_remaining < 1000` | Critical | Review AI usage, consider increasing budget |
| `BackupFailed` | `last_backup_timestamp < now() - 26h` | Critical | Run `backup_database.py` manually, check storage |

## Warning Alerts (investigate within 1 hour)

| Alert | Condition | Severity | Runbook |
|-------|-----------|----------|---------|
| `APIHighLatency` | `histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) > 2` | Warning | Check database load, slow queries, external API latency |
| `RateLimitHit` | `rate(http_requests_total{status="429"}[5m]) > 0.1` | Warning | Check for abusive clients, adjust `RATE_LIMIT_PER_MINUTE` |
| `AILatencyHigh` | `histogram_quantile(0.95, rate(ai_request_duration_seconds_bucket[5m])) > 15` | Warning | Check AI provider status, consider circuit breaker |
| `AIErrorRate` | `rate(ai_requests_total{outcome="error"}[5m]) > 0.1` | Warning | Check AI provider status, API keys, quotas |
| `DiskSpaceLow` | `disk_free_bytes / disk_total_bytes < 0.15` | Warning | Clean up old logs, backups, expand volume |
| `MemoryHigh` | `container_memory_usage_bytes / container_spec_memory_limit_bytes > 0.85` | Warning | Check for memory leaks, increase limit |
| `QueueDepthHigh` | `reloop_job_queue_depth > 100` | Warning | Check background workers, scale consumers |

## Info Alerts (daily digest)

| Alert | Condition | Severity | Runbook |
|-------|-----------|----------|---------|
| `NewOrganisationRegistered` | `increase(organisations_created_total[24h]) > 0` | Info | Review verification queue |
| `ExchangeCompleted` | `increase(exchanges_completed_total[24h]) > 0` | Info | Business metrics tracking |

## PrometheusRule Example (for Prometheus Operator)

```yaml
apiVersion: monitoring.coreos.com/v1
kind: PrometheusRule
metadata:
  name: reloop-alerts
  namespace: monitoring
spec:
  groups:
    - name: reloop-critical
      interval: 30s
      rules:
        - alert: APIHighErrorRate
          expr: |
            sum(rate(http_requests_total{job="reloop-api",status=~"5.."}[5m]))
            /
            sum(rate(http_requests_total{job="reloop-api"}[5m]))
            > 0.05
          for: 2m
          labels:
            severity: critical
          annotations:
            summary: "High 5xx error rate on ReLoop API"
            description: "{{ $value | humanizePercentage }} of requests are failing with 5xx"
            runbook_url: "https://github.com/your-org/reloop/blob/main/docs/runbooks/high-error-rate.md"

        - alert: APIDown
          expr: up{job="reloop-api"} == 0
          for: 1m
          labels:
            severity: critical
          annotations:
            summary: "ReLoop API is down"
            description: "API instance {{ $labels.instance }} has been down for 1 minute"
            runbook_url: "https://github.com/your-org/reloop/blob/main/docs/runbooks/api-down.md"

        - alert: DatabaseUnavailable
          expr: |
            up{job="postgres"} == 0
            OR
            (db_pool_checked_out / db_pool_size) > 0.9
          for: 2m
          labels:
            severity: critical
          annotations:
            summary: "Database unavailable or connection pool exhausted"
            description: "Postgres is down or pool usage > 90%"
            runbook_url: "https://github.com/your-org/reloop/blob/main/docs/runbooks/database-unavailable.md"

    - name: reloop-warning
      interval: 60s
      rules:
        - alert: APIHighLatency
          expr: |
            histogram_quantile(0.95,
              sum(rate(http_request_duration_seconds_bucket{job="reloop-api"}[5m])) by (le)
            ) > 2
          for: 5m
          labels:
            severity: warning
          annotations:
            summary: "High API latency (p95 > 2s)"
            description: "95th percentile latency is {{ $value }}s"
            runbook_url: "https://github.com/your-org/reloop/blob/main/docs/runbooks/high-latency.md"

        - alert: RateLimitHit
          expr: |
            sum(rate(http_requests_total{job="reloop-api",status="429"}[5m]))
            /
            sum(rate(http_requests_total{job="reloop-api"}[5m]))
            > 0.1
          for: 5m
          labels:
            severity: warning
          annotations:
            summary: "High rate limit hit rate"
            description: "{{ $value | humanizePercentage }} of requests are being rate limited"
            runbook_url: "https://github.com/your-org/reloop/blob/main/docs/runbooks/rate-limit.md"

        - alert: AILatencyHigh
          expr: |
            histogram_quantile(0.95,
              sum(rate(ai_request_duration_seconds_bucket{job="reloop-api"}[5m])) by (le)
            ) > 15
          for: 5m
          labels:
            severity: warning
          annotations:
            summary: "High AI provider latency"
            description: "95th percentile AI latency is {{ $value }}s"
            runbook_url: "https://github.com/your-org/reloop/blob/main/docs/runbooks/ai-latency.md"
```

## Grafana Dashboard Panels (suggested)

1. **API Overview**: Request rate, error rate, p50/p95/p99 latency
2. **Database**: Connection pool usage, query latency, active connections
3. **AI Provider**: Request rate, latency, token usage, budget remaining, error rate
4. **Business Metrics**: Active listings, exchanges, inquiries, impact metrics
5. **System**: CPU, memory, disk, network I/O
6. **Background Jobs**: Queue depth, job duration, success/failure rate