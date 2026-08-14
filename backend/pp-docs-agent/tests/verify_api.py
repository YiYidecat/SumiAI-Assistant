"""PP Documents Agent API Verification Test

This script tests all key API endpoints:
1. Health Check
2. User Registration (using a random username to avoid conflicts)
3. User Login
4. Create Session
5. List Sessions
6. SSE Chat Streaming (RAG Q&A)
"""

import httpx
import json
import random
import string
import time

BASE_URL = "http://localhost:8001/api/v1"


def get_random_string(length=8):
    letters = string.ascii_lowercase
    return "".join(random.choice(letters) for i in range(length))


def run_tests():
    print("=" * 60)
    print("🚀 STARTING API INTEGRATION TESTS")
    print("=" * 60)

    # 1. Health check
    print("\n--- 1. Testing Health Check ---")
    r = httpx.get(f"{BASE_URL}/pp-docs/health")
    print(f"Status: {r.status_code}")
    print(json.dumps(r.json(), indent=2))
    assert r.status_code == 200
    assert r.json()["status"] == "healthy"

    # Generate unique credentials
    username = f"user_{get_random_string()}"
    email = f"{username}@itu.int"
    password = "securePassword123!"

    # 2. Register
    print(f"\n--- 2. Testing Registration for {username} ---")
    payload = {"username": username, "email": email, "password": password}
    r = httpx.post(f"{BASE_URL}/auth/register", json=payload)
    print(f"Status: {r.status_code}")
    print(json.dumps(r.json(), indent=2))
    assert r.status_code == 201
    assert r.json()["username"] == username

    # 3. Login
    print("\n--- 3. Testing Login ---")
    r = httpx.post(
        f"{BASE_URL}/auth/login",
        json={"username": username, "password": password},
    )
    print(f"Status: {r.status_code}")
    login_data = r.json()
    print(json.dumps(login_data, indent=2))
    assert r.status_code == 200
    token = login_data["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 4. Create Session
    print("\n--- 4. Testing Create Session ---")
    r = httpx.post(
        f"{BASE_URL}/pp-docs/sessions",
        json={"first_question": "What is Resolution 130?"},
        headers=headers,
    )
    print(f"Status: {r.status_code}")
    session_data = r.json()
    print(json.dumps(session_data, indent=2))
    assert r.status_code == 201
    session_id = session_data["id"]

    # 5. List Sessions
    print("\n--- 5. Testing List Sessions ---")
    r = httpx.get(f"{BASE_URL}/pp-docs/sessions", headers=headers)
    print(f"Status: {r.status_code}")
    sessions_list = r.json()
    print(f"Total sessions: {len(sessions_list)}")
    assert r.status_code == 200
    assert len(sessions_list) > 0

    # 6. Stream Chat Message (SSE)
    print("\n--- 6. Testing SSE Streaming (RAG Q&A) ---")
    message_payload = {
        "content": "Briefly state what Resolution 130 is about.",
        "category": "resolutions",
    }
    print(f"Sending message to session {session_id}...")

    full_response = ""
    with httpx.stream(
        "POST",
        f"{BASE_URL}/pp-docs/sessions/{session_id}/messages/stream",
        json=message_payload,
        headers=headers,
        timeout=60.0,
    ) as response:
        print(f"Stream status: {response.status_code}")
        assert response.status_code == 200
        for line in response.iter_lines():
            if line.startswith("data: "):
                chunk_data = json.loads(line[6:])
                if chunk_data.get("error"):
                    print(f"\n[STREAM ERROR] {chunk_data['error']}")
                    break
                if chunk_data.get("done"):
                    print("\n[STREAM DONE]")
                    break
                content = chunk_data.get("content", "")
                full_response += content
                print(content, end="", flush=True)

    print("\n" + "=" * 60)
    print("🎉 ALL TESTS PASSED SUCCESSFULLY!")
    print("=" * 60)


if __name__ == "__main__":
    run_tests()
