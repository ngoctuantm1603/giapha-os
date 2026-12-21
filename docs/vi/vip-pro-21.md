# Hướng dẫn Gia Phả VIP PRO 2.1

## 1. Khai báo bố mẹ ở ngay hồ sơ của người con

Mở hồ sơ người con → **Thêm bố** → chọn một người đã có hoặc tạo mới → Lưu. Sau đó **Thêm mẹ** tương tự. Khi có đủ bố và mẹ ruột, hệ thống tự ghép quan hệ vợ/chồng nếu cả hai chưa có hôn nhân với người khác. Không cần tìm lại hồ sơ của bố để nối mẹ. Nếu cặp đó đã được nối, không thêm trùng.

![Thêm mẹ tại hồ sơ người con](../screenshots/vippro21/v21-01-parent.png)

Nếu một trong hai đã có vợ/chồng khác, biểu mẫu hiện hai lựa chọn: **Kết nối vợ/chồng** hoặc **Chỉ lưu cha mẹ – con**. Hệ thống chưa ghi bất kỳ hồ sơ mới nào trước khi người dùng chọn. Nếu quan hệ không kết hôn, chọn chỉ lưu cha mẹ – con, hoặc xóa đúng liên kết vợ/chồng đã tạo; liên kết với con vẫn giữ nguyên. Cha mẹ nuôi không tự tạo hôn nhân.

![Xác nhận trường hợp nhiều vợ/chồng](../screenshots/vippro21/v21-02-conflict.png)

Ghi chú **Vợ cả**, **Vợ hai**, **Chồng trước**... có thể cập nhật bằng nút **Ghi chú** ở mục vợ/chồng mà không xóa quan hệ. Phần mềm không tự đánh số vợ/chồng.

## 2. Thêm nhiều anh/chị/em

Trong hồ sơ thành viên, đến mục **Anh/chị/em → Thêm nhiều anh/chị/em**. Các cha mẹ chung đã có được chọn sẵn cho từng dòng. Nhập tên, giới tính, năm sinh và thứ tự sinh (hai mục sau tùy chọn), hoặc mở **Chọn người đã có trong gia phả** để dùng hồ sơ cũ. Đối với anh chị em cùng cha khác mẹ hoặc cùng mẹ khác cha, bỏ chọn người cha/mẹ không chung và chọn cha/mẹ khác đã có trong gia phả. Nếu chưa có hồ sơ cha/mẹ khác, khai bổ sung hồ sơ đó trước; sau đó chọn lại. Khi chưa biết cha mẹ chung, lưu nhiều bản nháp, không tạo quan hệ giả.

Thứ tự sinh chỉ nhập nếu biết, tính cả anh/chị/em đã có, bao gồm người đang mở. Hệ thống không tự gán thứ tự theo dòng nhập. Nếu dòng nào bị lỗi, chỉ các dòng thành công được ghi; các dòng lỗi vẫn nằm trong biểu mẫu để sửa và thử lại.

![Thêm nhiều anh chị em](../screenshots/vippro21/v21-03-bulk.png)

## 3. Xem toàn bộ gia phả hoặc một nhánh

Trong Sơ đồ cây, Mindmap hoặc Bong bóng, mở **Phạm vi hiển thị**. Chọn **Toàn bộ gia phả** để tự tìm các tổ tiên cao nhất và hiển thị các nhánh riêng chưa kết nối. Khi nhập tổ tiên mới, phạm vi tự động mở rộng. Chọn một người cụ thể để chỉ xem nhánh của người đó. Đây là lựa chọn cá nhân trên trình duyệt; không thay đổi đời, gia chủ, hay quan hệ. Liên kết chia sẻ chứa gốc cụ thể vẫn mở đúng nhánh.

![Sơ đồ cây theo các nhóm cha mẹ](../screenshots/vippro21/v21-04-tree.png)

Các con được nhóm theo cha mẹ thực tế, kể cả khi một người có nhiều vợ/chồng. Cặp có con chung nhưng chưa khai hôn nhân vẫn hiện đủ thẻ cha mẹ, không tự hiển thị nhẫn cưới. Nếu chưa biết cha/mẹ còn lại, nhãn chỉ liệt kê người đã biết.

![Mindmap](../screenshots/vippro21/v21-05-mindmap.png)

![Bong bóng](../screenshots/vippro21/v21-06-bubble.png)

## 4. Kiểm tra và quyền

Admin/Editor được thêm, nối và chỉnh quan hệ; thành viên không có nút thêm/sửa. Kiểm tra gia phả liệt kê cặp cha mẹ ruột chưa khai hôn nhân để xem lại nếu cần, không tự sửa dữ liệu lịch sử. Bao gồm bản nháp và lịch sử trong backup database đầy đủ; bản xuất JSON gia phả vẫn chỉ chứa gia phả chính thức. Sơ đồ rất lớn có thể cần thu gọn nhánh hoặc chuyển sang xem theo một người.

Ảnh minh họa lấy từ môi trường thử nghiệm, không dùng dữ liệu thật.
