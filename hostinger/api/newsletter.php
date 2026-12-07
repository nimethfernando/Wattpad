<?php
/**
 * Avora Library — Hostinger Newsletter Subscription Handler
 * Replaces Next.js POST /api/newsletter when running on Hostinger Shared Hosting (PHP).
 */

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Method not allowed. Use POST.']);
    exit;
}

$raw = file_get_contents('php://input');
$data = json_decode($raw, true);
if (!is_array($data)) {
    $data = $_POST;
}

// Honeypot spam guard
if (!empty($data['website']) || !empty($data['hp'])) {
    echo json_encode(['success' => true, 'message' => 'Subscribed to Avora Reader Digest!']);
    exit;
}

$email = strtolower(trim(str_replace(["\r", "\n"], '', (string)($data['email'] ?? ''))));
$source = trim(str_replace(["\r", "\n"], '', (string)($data['source'] ?? 'footer')));

if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Please enter a valid email address.']);
    exit;
}

$storeDir = __DIR__ . '/_submissions';
if (!is_dir($storeDir)) {
    @mkdir($storeDir, 0750, true);
}
$logFile = $storeDir . '/subscribers.jsonl';

// Deduplicate existing subscribers
$alreadySubscribed = false;
if (file_exists($logFile)) {
    $lines = @file($logFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if (is_array($lines)) {
        foreach ($lines as $line) {
            $item = json_decode($line, true);
            if (is_array($item) && isset($item['email']) && strtolower($item['email']) === $email) {
                $alreadySubscribed = true;
                break;
            }
        }
    }
}

if (!$alreadySubscribed) {
    $record = [
        'id' => 'sub_' . time() . '_' . substr(bin2hex(random_bytes(3)), 0, 5),
        'email' => $email,
        'source' => $source,
        'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown',
        'subscribedAt' => gmdate('c'),
    ];
    @file_put_contents(
        $logFile,
        json_encode($record, JSON_UNESCAPED_UNICODE) . PHP_EOL,
        FILE_APPEND | LOCK_EX
    );

    $host = preg_replace('/[^a-zA-Z0-9.-]/', '', $_SERVER['HTTP_HOST'] ?? 'avoralibrary.com');
    $fromDomain = preg_replace('/^www\./i', '', $host);
    $headers = "MIME-Version: 1.0\r\n"
        . "Content-Type: text/plain; charset=UTF-8\r\n"
        . "From: Avora Library <noreply@{$fromDomain}>\r\n";

    @mail(
        $email,
        'Welcome to Avora Library Weekly Story Digest!',
        "Thanks for joining the Avora Library Weekly Story Digest!\n\nYou'll receive curated serialized fiction highlights, new releases, and community writing contest announcements.\n\nHappy reading!\nhttps://www.avoralibrary.com",
        $headers
    );
}

echo json_encode([
    'success' => true,
    'alreadySubscribed' => $alreadySubscribed,
    'message' => $alreadySubscribed
        ? 'You are already subscribed to Avora Reader Digest!'
        : 'Subscribed to Avora Reader Digest!',
]);
