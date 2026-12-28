/** Vietnamese descriptions of the parts and starter builds, and the state of a device on its bus. See index.ts. */
export const PARTS = {
  // Starter builds
  'Balanced 6S freestyle rig with GPS rescue': 'Bản freestyle 6S cân bằng, có GPS cứu hộ',
  'Ducted, forgiving, happy close to walls': 'Có ống bao cánh, dễ lái, bay sát tường tốt',
  'H743, 3D LiDAR, flow, GPS and a 400 g parcel': 'H743, LiDAR 3D, cảm biến dòng quang, GPS và kiện hàng 400 g',
  'Six motors, RPM telemetry, survives a motor-out': 'Sáu động cơ, đo vòng tua, vẫn bay được khi hỏng một động cơ',

  // Frames
  'Full propeller ducts. Survives bumps and gains static thrust, but the ducts catch the wind.': 'Ống bao kín quanh cánh quạt. Chịu va chạm và tăng lực đẩy tĩnh, nhưng ống bao cản gió.',
  'Symmetric 225 mm X with 5 mm arms. Equal roll and pitch inertia, the reference freestyle airframe.': 'Khung chữ X đối xứng 225 mm, cánh tay dày 5 mm. Quán tính roll và pitch bằng nhau, là khung freestyle chuẩn.',
  'Front arms swept wide and back so no propeller enters the camera view. The rotor centroid sits behind the nose.': 'Hai cánh tay trước dang rộng và lùi về sau để cánh quạt không lọt vào khung hình camera. Tâm các rotor nằm phía sau mũi.',
  'Twin longerons and cross booms carry a long payload bay. High pitch inertia, high payload limit.': 'Hai dầm dọc và các thanh ngang đỡ khoang hàng dài. Quán tính pitch lớn, tải trọng cho phép cao.',
  'Six 230 mm arms. Can keep roll, pitch and altitude after losing one motor if the firmware reallocates thrust.': 'Sáu cánh tay 230 mm. Mất một động cơ vẫn giữ được roll, pitch và độ cao nếu firmware chia lại lực đẩy.',

  // Motors and propellers
  'Light 14 mm stator for 3 inch ducts on 3S or 4S.': 'Stator 14 mm nhẹ, cho khung ống bao 3 inch chạy 3S hoặc 4S.',
  'The 6S freestyle standard: wide torque band, tolerant of aggressive propellers.': 'Chuẩn freestyle 6S: dải mô-men rộng, chịu được cánh quạt tải nặng.',
  'Short wide stator and high KV: fastest spool, made for 4S. Overheats ESCs on 6S.': 'Stator thấp và rộng, KV cao: tăng tốc nhanh nhất, dành cho 4S. Chạy 6S sẽ làm ESC quá nhiệt.',
  'Large stator, low KV. Efficient with 7 inch propellers on 6S.': 'Stator lớn, KV thấp. Hiệu suất tốt với cánh quạt 7 inch trên 6S.',
  'Cinema-lifter torque for 8 inch propellers. Heavy and slow to spool.': 'Mô-men lớn cho cánh quạt 8 inch của máy chở camera. Nặng và tăng tốc chậm.',
  'Square-tipped three blade made to run with a small duct gap.': 'Ba lá đầu vuông, làm để chạy với khe hở nhỏ trong ống bao.',
  'The default freestyle propeller: strong grip, moderate current.': 'Cánh quạt freestyle mặc định: bám tốt, dòng điện vừa phải.',
  'Two steep blades. Highest top speed, least low-speed grip.': 'Hai lá góc lớn. Tốc độ tối đa cao nhất, bám kém nhất khi bay chậm.',
  'Low pitch and thin tips: quiet, smooth, low current, modest top end.': 'Góc cánh nhỏ, đầu mỏng: êm, mượt, ít tốn điện, tốc độ tối đa vừa phải.',
  'Large slow disc for long-range cruise.': 'Cánh lớn quay chậm để bay đường dài.',
  'Stiff glass-filled blades for payload work with 3115 class motors.': 'Lá cứng pha sợi thủy tinh, chở hàng với động cơ cỡ 3115.',

  // Speed controllers
  'One per arm. PWM input: slower response and no RPM telemetry.': 'Mỗi cánh tay một chiếc. Nhận tín hiệu PWM: phản hồi chậm hơn và không đo được vòng tua.',
  'Heatsinked single ESC with DShot600 and RPM telemetry. The usual choice for hexacopters.': 'ESC đơn có tản nhiệt, DShot600 và đo vòng tua. Lựa chọn quen thuộc cho máy bay sáu cánh.',
  'Four channels on one board with current sensor and a 5 V / 2 A regulator.': 'Bốn kênh trên một mạch, có cảm biến dòng và bộ ổn áp 5 V / 2 A.',
  'Up to 8S with a heat spreader. No regulator: the flight controller needs its own.': 'Chịu tới 8S, có tấm tản nhiệt. Không có ổn áp: mạch bay cần nguồn riêng.',

  // Flight controllers, power, radio
  'One IMU, four motor pins, three UARTs. No I²C, no OSD chip and no regulator: feed it 5 V.': 'Một IMU, bốn chân động cơ, ba UART. Không có I²C, chip OSD và ổn áp: phải cấp 5 V.',
  'Dual IMU, barometer, six motor pins, five UARTs, I²C and an analog OSD chip.': 'Hai IMU, khí áp kế, sáu chân động cơ, năm UART, I²C và chip OSD analog.',
  '1 kHz loop, dual low-noise IMU, dual barometer, eight motor pins, six UARTs, I²C, SPI and a large compute budget.': 'Vòng lặp 1 kHz, hai IMU ít nhiễu, hai khí áp kế, tám chân động cơ, sáu UART, I²C, SPI và nhiều thời gian tính toán.',
  'Six battery outputs, clean 5 V and 12 V rails and a 200 A current sensor.': 'Sáu ngõ ra pin, nguồn 5 V và 12 V sạch, cảm biến dòng 200 A.',
  '4 ms link latency. Loses more signal behind concrete than 915 MHz.': 'Độ trễ 4 ms. Bị bê tông chắn thì mất sóng nhiều hơn loại 915 MHz.',
  '18 ms link latency, but the long wavelength bends around buildings.': 'Độ trễ 18 ms, nhưng bước sóng dài nên vòng qua được các tòa nhà.',

  // Batteries
  'Light and mild. Good for micro ducts, short on punch.': 'Nhẹ và hiền. Hợp với khung ống bao nhỏ, yếu khi cần bốc.',
  'Classic 5 inch pack and the upper limit for the 3 inch ducted frame.': 'Pin quen thuộc của máy 5 inch và là mức tối đa cho khung ống bao 3 inch.',
  'High voltage and very low resistance: barely sags on a punch-out.': 'Điện áp cao, nội trở rất thấp: hầu như không sụt áp khi bốc lên đột ngột.',
  '21700 cells. Long hover time, deep sag above 35 A.': 'Cell 21700. Treo máy được lâu, sụt áp mạnh khi vượt 35 A.',
  'Brick for heavy-lift frames. Large mass far above the arms.': 'Khối pin cho khung chở nặng. Khối lượng lớn, nằm cao hơn hẳn các cánh tay.',

  // Sensors
  'Mast keeps the compass away from battery wires. Position degrades between tall buildings.': 'Trụ đỡ giữ la bàn cách xa dây pin. Định vị kém đi giữa các tòa nhà cao.',
  'Foam-covered DPS368 on I²C, a quarter of the noise of the on-board sensors.': 'DPS368 bọc mút, nối I²C, nhiễu chỉ bằng một phần tư cảm biến có sẵn trên mạch.',
  'Measures ground motion and height near the ground. UART, or SPI on the H743.': 'Đo chuyển động so với mặt đất và độ cao khi bay thấp. Nối UART, hoặc SPI trên H743.',
  'Configurable ray grid over 360° in five elevation rings, 60 m range, 20 scans per second.': 'Lưới tia 360° chỉnh được, năm vòng góc nâng, tầm 60 m, quét 20 lần mỗi giây.',
  'Four short-range sonars on I²C: front, right, back and left up to 4.5 m.': 'Bốn cảm biến siêu âm tầm gần nối I²C: trước, phải, sau và trái, xa tới 4.5 m.',

  // Video
  '4 ms glass to glass. Noisy picture that breaks up instead of freezing.': 'Độ trễ hình 4 ms. Hình nhiễu, khi yếu sóng thì vỡ hình chứ không đứng hình.',
  'Clean wide image at 28 ms latency. Needs battery voltage.': 'Hình rộng, sạch, độ trễ 28 ms. Cần điện áp pin.',
  'Pitch and roll stabilised camera steered by api.setGimbal(). Runs from 12 V or battery.': 'Camera chống rung trục pitch và roll, điều khiển bằng api.setGimbal(). Dùng nguồn 12 V hoặc pin.',
  'Adjustable 5.8 GHz transmitter. Without an antenna the output stage overheats.': 'Bộ phát 5.8 GHz chỉnh được công suất. Không gắn ăng-ten thì tầng phát quá nhiệt.',
  'Circular polarisation rejects reflections off buildings. Tall and fragile.': 'Phân cực tròn, loại được sóng dội từ tòa nhà. Cao và dễ gãy.',
  'Short and crash proof, with weaker range.': 'Ngắn, chịu được va đập, nhưng tầm phát kém hơn.',

  // Accessories
  'Holds a 400 g parcel under the belly. api.releasePayload() lets it go and shifts the centre of mass.': 'Giữ kiện hàng 400 g dưới bụng. api.releasePayload() thả hàng và làm trọng tâm dịch chuyển.',
  'Eight WS2812 LEDs driven by api.setLed().': 'Tám đèn LED WS2812, điều khiển bằng api.setLed().',
  '100 dB beeper. Sounds on low voltage, lost link and from api.setBuzzer().': 'Còi 100 dB. Kêu khi điện áp thấp, mất tín hiệu và khi gọi api.setBuzzer().',

  // State of a device on its bus
  online: 'đã kết nối',
  'TX wired to TX': 'TX nối vào TX',
  'no UART': 'chưa nối UART',
  'no start command': 'thiếu lệnh khởi động',
  'no FC': 'không có mạch bay',
  'SDA/SCL swapped': 'đảo SDA/SCL',
  'no I²C': 'chưa nối I²C',
  'no control wire': 'thiếu dây điều khiển',
  'bus conflict': 'xung đột bus',
  'no power': 'không có nguồn',
} as const;
