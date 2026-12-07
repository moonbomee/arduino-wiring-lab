# arduino-wiring-lab

아두이노 메가 2560과 빵판 그림에 점퍼선을 그려 보고, 회로를 풀어 맞는지 채점하는 연습 도구.

https://moonbomee.github.io/arduino-wiring-lab/

컴퓨터에서 돌리려면 이 폴더에서 서버를 켜고 `http://127.0.0.1:8303/?p=<문제 id>`를 연다.

```bash
python3 -m http.server 8303 --bind 127.0.0.1
```

두 곳을 차례로 클릭하면 선, 선을 클릭하면 삭제. Cmd/Ctrl+Z 되돌리기, Esc 취소, 트랙패드를 벌려 확대.
채점해서 오답이면 `힌트`를 누를 때마다 틀린 이유가 하나씩 나온다.

## 문제 추가

`problems/<id>.json`을 만들고 `problems/index.json`에 `"<id>"`를 적으면 그 순서대로 이전·다음으로 넘어간다(id는 `장-번호-이름`이고 앞의 둘이 문제 번호 `3-7`로 보인다). 예: `problems/03-7-two-leds.json`을 만들고 목록에 `"03-7-two-leds"` 추가 → `?p=03-7-two-leds`.
빌드는 없다. `main`에 푸시하면 GitHub Pages에 그대로 올라간다.
파일에 빠진 값이나 없는 구멍이 있거나, `solution`이 채점을 통과하지 못하면 화면 위에 이유가 나온다.

```json
{
  "title": "브라우저 탭에 보이는 이름. 답이 드러나지 않게",
  "question_en": "Draw the jumper wires ...",
  "question_ko": "영어 문제 아래에 보이는 해석",
  "sketch": ["int led = 2;", "한 줄에 하나씩"],
  "parts": [
    { "id": "R1", "type": "resistor", "ohms": 220, "at": ["e5", "f5"] },
    { "id": "LED1", "type": "led", "at": ["h9", "j11"] },
    { "id": "R2", "type": "resistor", "ohms": 10000, "at": ["c16", "c20"] },
    { "id": "BTN1", "type": "button", "at": ["e24", "f24"] }
  ],
  "pins": { "D2": "OUTPUT", "D15": "INPUT" },
  "states": [
    { "press": [], "read": { "D15": "LOW" }, "write": { "D2": "HIGH" }, "expect": { "LED1": "on" } },
    { "press": ["BTN1"], "read": { "D15": "HIGH" }, "write": { "D2": "LOW" }, "expect": { "LED1": "off" } }
  ],
  "solution": [["D2", "a5"], ["h5", "g9"], ["g11", "GND"], ["D15", "a24"], ["b20", "b24"], ["a16", "GND.2"], ["g24", "5V"]],
  "explain_ko": "정답일 때와 답 보기에서 나오는 한 줄. 짧은 구로"
}
```

- `pins`: 스케치가 쓰는 핀. `OUTPUT`, `INPUT`, `INPUT_PULLUP`, I2C는 `SDA`(20), `SCL`(21). `"57"`처럼 숫자만 써도 된다.
- `states`: 스케치가 제대로 돌 때의 상태 전부. 앱은 스케치를 실행하지 않으므로 코드와 맞게 직접 적는다.
  - `press` 누르고 있는 버튼.
  - `turn` 가변저항 위치 `{"VR1": 0.5}` (0~1). `pot`이 있으면 모든 상태에 필요하다.
  - `sense` 센서 상황. `pir`·`ir`은 `true`/`false`(감지), `ultrasonic`은 거리(cm).
  - `read` 입력 핀마다 읽혀야 하는 값: `HIGH`/`LOW`/`PULSE` 또는 `analogRead` 값 0~1023.
  - `write` 코드가 출력 핀마다 내보내는 값: `HIGH`/`LOW`/`PULSE`/`TONE` 또는 `analogWrite` 값 0~255.
  - `expect` 부품이 해야 하는 동작: LED `on`/`off`/0~255, 7세그먼트 숫자(`""`는 꺼짐), 스피커 `sound`/`silent`, 모터 -255~255(부호는 방향, 전체가 반대로 돌아도 정답).
  - 해당 없는 칸은 뺀다. 정답이면 상태를 적은 순서대로 자동으로 번갈아 보여 준다.
  - 상태 이름은 자동으로 붙고, `name`으로 바꿀 수 있다.
- `groups`: 핀 여러 개를 한 이름으로 묶는다. `{"SEG": ["58", …, "64"]}`로 두면 `"pins": {"SEG": "OUTPUT"}`, `"write": {"SEG": "1111110"}`(순서대로 1=HIGH).
- `solution`: 예시 정답. 구멍 하나에는 다리나 선이 하나만 들어간다. 채점은 이 목록과 비교하지 않고 회로를 풀어서 한다.

### 위치 이름(대소문자 구분)

- 빵판 `a1`~`j30`. `a`~`e`와 `f`~`j`가 각각 한 줄로 이어져 있다.
- 레일 `L+1`~`L+30`, `L-…`, `R+…`, `R-…`. 위에서 아래까지 끊기지 않는다.
- 핀 `D0`~`D53`, `A0`~`A15`(`D54`~`D69`도 같은 핀), `5V` `5V.2` `5V.3`, `GND` `GND.2`~`GND.5`, `3V3`, `VIN`.
  - `5V`, `GND.2`, `GND.3`은 왼쪽, `GND`는 13번 위, `GND.4`, `GND.5`, `5V.2`, `5V.3`은 아래쪽 헤더에 있다.

### 부품

| type | at 순서 | 비고 |
| --- | --- | --- |
| `resistor` | 양쪽 다리 | `ohms` 필수 |
| `led` | 긴 다리(+), 짧은 다리(-) | 긴 다리를 두 열 왼쪽에 둬야 길이 차이가 보인다: `["h18","j20"]` |
| `button` | 양쪽 다리 | 두 다리 버튼 |
| `button4` | 왼쪽 위, 오른쪽 위, 왼쪽 아래, 오른쪽 아래 | 가운데 홈에 걸친 네 다리 버튼. 위 둘, 아래 둘은 늘 이어져 있고 누르면 위아래가 이어진다. 예: `["e20","f20","e22","f22"]` |
| `pot` | 끝, 가운데, 끝 | `ohms` 필수. 양 끝은 바꿔 이어도 정답 |
| `speaker` | +, - | |
| `motor` | 두 다리 | |
| `driver` | L293D 1~16번 다리 | `"at": "e8"`처럼 1번 다리 구멍만 적는다(e열) |
| `seg7` | 1~10번 다리 (e d COM c dp b a COM f g) | `common` 필수(`anode`/`cathode`). `at`은 1번 다리(c열). 숫자 모양을 바꾸려면 `digits`: `{"7": "abcf"}` |
| `pir` | VCC, OUT, GND | |
| `ir` | VCC, GND, OUT | 물체가 있으면 OUT이 LOW |
| `ultrasonic` | VCC, TRIG, ECHO, GND | |
| `accel` | GND, VCC, SDA, SCL | |

- `pot`, `speaker`, `motor`, 센서는 `"at": "j6"`처럼 첫 구멍만 적으면 아래로 자동 배치된다(보드 오른쪽에 그려지므로 j열).
- 센서 다리 순서가 시험 그림과 다르면 부품에 `"legs": ["VCC", "GND", "OUT"]`처럼 적어 바꾼다.

## 확인하지 않은 부분

아래는 흔히 쓰는 값과 표준 배치를 따랐다. 실제 부품이나 시험 그림과 다르면 문제 파일을 고친다.

- 저항값(LED 220Ω, 풀업·풀다운 10kΩ, 스피커 220Ω), 가변저항 10kΩ
- 네 다리 버튼(`button4`)의 다리 배치
- L293D 핀 배치와 모터 전원(VCC2)을 5V에서 받는 것(Vin도 정답 처리)
- 1자리 7세그먼트를 COM 저항 하나로 잇는 회로
- PIR·IR·초음파·가속도 센서의 다리 순서, IR 모듈 종류(감지하면 LOW)
