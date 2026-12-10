// Contoh middleware observability ringan ASP.NET Core (mis. layanan BE-JAMPLUS).
// Mengukur latensi per endpoint menggunakan Stopwatch, menormalisasi segmen angka/GUID -> :id,
// dan mengirim batch event non-blocking ke PulseScope POST /api/ingest.

using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Hosting;

namespace PulseScope.AspNetCoreExample;

public sealed record TelemetryEvent(
    string Method,
    string RoutePattern,
    int StatusCode,
    double LatencyMs,
    string RecordedAt
);

public sealed class PulseScopeBackgroundCollector : BackgroundService
{
    private readonly ConcurrentQueue<TelemetryEvent> _queue = new();
    private readonly HttpClient _httpClient;
    private readonly string _collectorUrl;
    private readonly string _apiKey;
    private const int MaxQueueCapacity = 500;
    private const int MaxBatchSize = 25;

    public PulseScopeBackgroundCollector(HttpClient httpClient, string collectorUrl, string apiKey)
    {
        _httpClient = httpClient;
        _httpClient.Timeout = TimeSpan.FromMilliseconds(1500);
        _collectorUrl = collectorUrl;
        _apiKey = apiKey;
    }

    public void Enqueue(TelemetryEvent ev)
    {
        if (_queue.Count >= MaxQueueCapacity) return; // Drop aman agar tidak memicu memory leak
        _queue.Enqueue(ev);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await FlushAsync(stoppingToken);
        }
    }

    private async Task FlushAsync(CancellationToken ct)
    {
        if (_queue.IsEmpty || string.IsNullOrWhiteSpace(_apiKey)) return;

        var batch = new List<TelemetryEvent>(MaxBatchSize);
        while (batch.Count < MaxBatchSize && _queue.TryDequeue(out var item))
        {
            batch.Add(item);
        }

        if (batch.Count == 0) return;

        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, _collectorUrl)
            {
                Content = JsonContent.Create(new { events = batch })
            };
            req.Headers.Add("x-api-key", _apiKey);
            using var res = await _httpClient.SendAsync(req, ct);
        }
        catch
        {
            // Collector gagal tidak boleh mengganggu proses bisnis utama BE-JAMPLUS
        }
    }
}

public sealed class PulseScopeMiddleware
{
    private static readonly Regex NumericSegment = new(@"^/\d+$", RegexOptions.Compiled);
    private static readonly Regex GuidSegment = new(
        @"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
        RegexOptions.Compiled
    );

    private readonly RequestDelegate _next;
    private readonly PulseScopeBackgroundCollector _collector;

    public PulseScopeMiddleware(RequestDelegate next, PulseScopeBackgroundCollector collector)
    {
        _next = next;
        _collector = collector;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        var sw = Stopwatch.StartNew();
        try
        {
            await _next(context);
        }
        finally
        {
            sw.Stop();
            var normalizedRoute = NormalizePath(context.Request.Path.Value ?? "/");
            _collector.Enqueue(new TelemetryEvent(
                Method: context.Request.Method.ToUpperInvariant(),
                RoutePattern: normalizedRoute,
                StatusCode: context.Response.StatusCode,
                LatencyMs: Math.Round(sw.Elapsed.TotalMilliseconds, 2),
                RecordedAt: DateTimeOffset.UtcNow.ToString("O")
            ));
        }
    }

    private static string NormalizePath(string rawPath)
    {
        var segments = rawPath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        for (var i = 0; i < segments.Length; i++)
        {
            if (int.TryParse(segments[i], out _) || GuidSegment.IsMatch(segments[i]))
            {
                segments[i] = ":id";
            }
        }
        return "/" + string.Join('/', segments);
    }
}
