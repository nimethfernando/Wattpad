<?php
/**
 * Avora Library — Hostinger Password Reset Dispatch Handler
 * Replaces Next.js POST /api/auth/forgot-password on Hostinger Shared Hosting (PHP).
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

$email = strtolower(trim(str_replace(["\r", "\n"], '', (string)($data['email'] ?? ''))));

if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'A valid email address is required.']);
    exit;
}

$token = 'tok_' . time() . '_' . bin2hex(random_bytes(8));
$host = preg_replace('/[^a-zA-Z0-9.-]/', '', $_SERVER['HTTP_HOST'] ?? 'www.avoralibrary.com');
$fromDomain = preg_replace('/^www\./i', '', $host);
$resetUrl = "https://{$host}/login/?resetToken=" . urlencode($token);

$headers = "MIME-Version: 1.0\r\n"
    . "Content-Type: text/plain; charset=UTF-8\r\n"
    . "From: Avora Library Security <noreply@{$fromDomain}>\r\n";

$body = "Hello,\n\n"
    . "We received a request to reset the password for your Avora Library account ({$email}).\n\n"
    . "Use this link to sign in and update your password:\n{$resetUrl}\n\n"
    . "If you did not request this reset, you can safely ignore this message.\n\n"
    . "— Avora Library Security Team";

@mail($email, 'Avora Library Password Recovery', $body, $headers);

$storeDir = __DIR__ . '/_submissions';
if (!is_dir($storeDir)) {
    @mkdir($storeDir, 0750, true);
}
@file_put_contents(
    $storeDir . '/password-resets.jsonl',
    json_encode(['email' => $email, 'createdAt' => gmdate('c')]) . PHP_EOL,
    FILE_APPEND | LOCK_EX
);

echo json_encode([
    'success' => true,
    'message' => 'Password reset instructions have been dispatched.',
]);
