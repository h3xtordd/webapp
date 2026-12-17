<?php
/**
 * Router for PHP Built-in Web Server:
 * Run from project root: php -S localhost:8080 backend/router.php
 */
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';

if (strpos($uriPath, '/api/') === 0 || $uriPath === '/api') {
    require __DIR__ . '/api.php';
    return true;
}

$filePath = dirname(__DIR__) . $uriPath;
if ($uriPath !== '/' && is_file($filePath)) {
    return false; // Let PHP built-in server serve static asset directly
}

if ($uriPath === '/' || $uriPath === '') {
    readfile(dirname(__DIR__) . '/index.html');
    return true;
}

http_response_code(404);
echo "404 Not Found";
return true;
