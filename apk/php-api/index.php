<?php
/**
 * API صغير بلغة PHP — جاهز للنشر على أي استضافة PHP عادية (أو Cloudflare/Apache).
 * مفيش أي مكتبة خارجية ومفيش قاعدة بيانات: بيشتغل من غير أي إعداد.
 *
 *   GET  /            → وصف الـAPI
 *   GET  /health      → {ok:true}
 *   GET  /items       → قائمة العناصر
 *   POST /items       → يضيف عنصر {title} ويرجّع العنصر
 *
 * ملاحظة: PHP مالوش رَن تايم على أندرويد، فالمسار ده بيطلع API جاهز للنشر —
 * مش APK. لو عايز تطبيق، حوّله لموقع واطلع منه APK بمسار HTML/JS.
 */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

$dataFile = __DIR__ . '/data/items.json';
if (!is_dir(dirname($dataFile))) {
    @mkdir(dirname($dataFile), 0775, true);
}
if (!file_exists($dataFile)) {
    file_put_contents($dataFile, "[]");
}

function items(string $file): array
{
    $raw = @file_get_contents($file);
    $list = json_decode($raw === false ? '[]' : $raw, true);
    return is_array($list) ? $list : [];
}

function save(string $file, array $list): void
{
    file_put_contents($file, json_encode(array_values($list), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$path = '/' . trim(str_replace(dirname($_SERVER['SCRIPT_NAME'] ?? '/'), '', $path), '/');

if ($method === 'GET' && ($path === '/' || $path === '')) {
    echo json_encode([
        'name' => 'PHP API',
        'endpoints' => ['GET /health', 'GET /items', 'POST /items {"title": "..."}'],
        'note' => 'مفيش مفاتيح ومفيش قاعدة بيانات — البيانات في ملف JSON جانب الـAPI.',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($method === 'GET' && $path === '/health') {
    echo json_encode(['ok' => true, 'time' => date('c')]);
    exit;
}

if ($method === 'GET' && $path === '/items') {
    echo json_encode(['items' => items($dataFile)], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($method === 'POST' && $path === '/items') {
    $body = json_decode(file_get_contents('php://input') ?: '{}', true);
    $title = is_array($body) ? trim((string)($body['title'] ?? '')) : '';
    if (mb_strlen($title) < 2) {
        http_response_code(422);
        echo json_encode(['error' => 'title لازم يكون حرفين على الأقل'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $list = items($dataFile);
    $item = ['id' => count($list) + 1, 'title' => $title, 'at' => date('c')];
    $list[] = $item;
    save($dataFile, $list);
    echo json_encode(['item' => $item], JSON_UNESCAPED_UNICODE);
    exit;
}

http_response_code(404);
echo json_encode(['error' => 'مش موجود: ' . $path], JSON_UNESCAPED_UNICODE);
