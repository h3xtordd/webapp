<?php
declare(strict_types=1);
ini_set('display_errors', '0');

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$normalized = str_replace('\\', '/', $uriPath);

if (strpos($normalized, '..') !== false) {
    http_response_code(403);
    exit('Forbidden');
}

if ($normalized === '/api' || strpos($normalized, '/api/') === 0) {
    require __DIR__ . '/api.php';
    return true;
}

if (
    preg_match('#^/(backend|\.git|\.htaccess|package\.json|start-server\.bat)#i', $normalized) ||
    preg_match('#/\.#', $normalized)
) {
    http_response_code(403);
    exit('Forbidden');
}

header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('Permissions-Policy: camera=(), microphone=(), geolocation=()');

$rootDir = dirname(__DIR__);
$filePath = realpath($rootDir . $normalized);

if ($normalized !== '/' && $filePath !== false && strpos($filePath, realpath($rootDir)) === 0 && is_file($filePath)) {
    if (strpos(str_replace('\\', '/', $filePath), '/assets/images/uploads/') !== false) {
        $ext = strtolower(pathinfo($filePath, PATHINFO_EXTENSION));
        if (!in_array($ext, ['png', 'jpg', 'jpeg', 'webp', 'gif'], true)) {
            http_response_code(403);
            exit('Forbidden');
        }
    }
    return false;
}

if ($normalized === '/' || $normalized === '') {
    header('Content-Type: text/html; charset=utf-8');
    readfile($rootDir . '/index.html');
    return true;
}

http_response_code(404);
exit('404 Not Found');
