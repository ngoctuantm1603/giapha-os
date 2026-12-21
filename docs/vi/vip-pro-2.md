# Gia Phả VIP PRO 2.0 — Hướng dẫn sử dụng

## Khai báo từ một người bất kỳ
Mở hồ sơ một người. Trong phần Gia đình, các nút Thêm bố, Thêm mẹ, Thêm vợ/chồng, Thêm con, Thêm nhiều con và Thêm anh/chị/em nằm ngay cạnh nhóm tương ứng. Có thể mở từ một người đã có hồ sơ, không cần tạo lại gia phả hoặc chọn thủy tổ.

![Các nhóm gia đình](../screenshots/vippro2/v2-01-family-actions.png)

Chọn hồ sơ đã có hoặc tạo hồ sơ mới; thông tin chưa biết được để trống. Kiểm tra câu xem trước trước khi lưu.

## Thêm con
Một vợ/chồng phù hợp được gợi ý và tích sẵn, nhưng chỉ tạo liên kết khi bấm Lưu. Nếu có nhiều vợ/chồng, phải chọn rõ người hoặc chưa xác định. Chọn Cha/mẹ khác để tìm hồ sơ khác hoặc tạo mới ngay trên form thêm từng con. Không tự tạo quan hệ hôn nhân. Nếu người con đã có cha/mẹ, phần mềm ưu tiên liên kết đã khai báo, không ghi đè cha/mẹ hiện hữu.

![Cha mẹ mặc định](../screenshots/vippro2/v2-02-default-parent.png)
![Người con đã có cha/mẹ](../screenshots/vippro2/v2-05-existing-parent.png)

Thêm nhiều con: chọn cha mẹ chung, nhập từng dòng. Có thể chọn cha/mẹ khác đã có hồ sơ. Nếu cần tạo người cha/mẹ mới, dùng Thêm con một lần rồi chọn người đó khi thêm nhiều con. Thứ tự sinh không mặc định theo số dòng. Dòng lỗi được giữ lại, không tạo hồ sơ rác.

![Nhập nhiều con](../screenshots/vippro2/v2-03-bulk-partial.png)

## Thứ tự sinh
Nhập số thứ tự thực tế, không phân biệt giới tính. Bỏ trống nếu chưa biết. Số 1 hiển thị Con đầu, số 2 hiển thị Con thứ 2. Trong hồ sơ cha/mẹ chọn Sắp xếp thứ tự sinh để sửa cả nhóm cùng một lần. Các nhóm có liên kết cha/mẹ chưa đầy đủ, khác cha/mẹ hoặc khác loại quan hệ được phân biệt, không tự suy diễn thứ tự. Trùng thứ tự trong nhóm bị chặn, kể cả sửa hồ sơ trực tiếp. Công cụ Thứ tự gia phả tính lại đời/dâu/rể với bản xem trước, không tự thay thứ tự sinh.

![Quản lý thứ tự](../screenshots/vippro2/v2-04-order-editor.png)

## Mở rộng sang anh chị em
Mở hồ sơ người hiện tại → Thêm anh/chị/em. Chọn cha mẹ chung thực tế; nếu còn thiếu, bổ sung bố hoặc mẹ chung ngay tại form bằng hồ sơ có sẵn hoặc hồ sơ mới. Có thể chỉ chọn một cha/mẹ chung cho anh chị em khác cha/mẹ; quan hệ nuôi có lựa chọn riêng. Chọn anh/chị/em để hỗ trợ nhập giới tính; danh xưng đang hiển thị trên danh sách được xác định khi có đủ thứ tự/tuổi thực tế, nếu chưa đủ thì dùng Anh/chị/em chung.

Nếu không biết cha mẹ chung, Lưu nháp. Bản nháp xuất hiện trong phần Anh chị em chờ nối gia đình, chưa tạo người hay đường nối giả trong cây. Editor hoặc Admin có thể tiếp tục hoặc bỏ bản nháp. Khi đủ cha mẹ chung, hoàn tất sẽ tạo các liên kết và xóa nháp cùng một giao dịch. Nếu lỗi, không lưu dở dang.

![Lưu nháp](../screenshots/vippro2/v2-06-draft.png)
![Bổ sung cha mẹ chung](../screenshots/vippro2/v2-07-shared-parents.png)

## Kiểm tra gia phả và phân quyền
Admin/Editor vào Bảng điều khiển → Kiểm tra gia phả. Trang chỉ đưa ra các gợi ý (hồ sơ không nối, một cha/mẹ, thiếu năm sinh không bắt buộc, trùng tên/thứ tự, sai đời/ngày sinh hoặc vòng lặp). Gốc gia phả có thể không có cha mẹ đã khai báo; không coi mọi trường hợp thiếu thông tin là lỗi. Không tự sửa. Admin xem nhật ký; Editor thêm/sửa hồ sơ, quan hệ, ảnh và bản nháp nhưng không xóa hồ sơ; Thành viên chỉ xem như trước.

![Kiểm tra gia phả](../screenshots/vippro2/v2-08-quality.png)

Ảnh chỉ dùng dữ liệu thử nghiệm. Bản nháp chưa nối và nhật ký được giữ trong database; bản sao lưu PostgreSQL đầy đủ bao gồm chúng, xuất JSON gia phả thông thường vẫn tập trung vào dữ liệu gia phả chính thức.
